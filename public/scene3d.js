// Pure WebGL 3D architectural monuments (Brunelleschi's Duomo, Campanile, Baptistery,
// Palazzo Vecchio, Ponte Vecchio) and 60 FPS GPU-batched 3D vehicles for MapLibre GL.
// Uses Float64-origin MVP pre-multiplication for sub-millimeter precision at any zoom.
window.Florence3D = (() => {
  const ORIGIN = [11.2555, 43.7715]; // Central Florence anchor for local-meter Float32 VBOs
  const VS = `
    #ifdef DISTRICT
    uniform vec4 u_district;
    varying mediump float v_fade;
    #endif
    attribute vec3 a_pos;
    attribute vec3 a_norm;
    attribute vec3 a_col;
    uniform mat4 u_mvp;
    varying vec3 v_norm;
    varying vec3 v_col;
    void main() {
      gl_Position = u_mvp * vec4(a_pos, 1.0);
      #ifdef DISTRICT
      float radius = max(1.,u_district.z);
      v_fade = u_district.w * (1. - smoothstep(.51,1.,distance(a_pos.xy,u_district.xy)/radius));
      #endif
      v_norm = a_norm;
      v_col = a_col;
    }
  `;
  const FS = `
    precision mediump float;
    #ifdef DISTRICT
    varying mediump float v_fade;
    #endif
    uniform vec3 u_sunDir;
    uniform vec3 u_sunCol;
    uniform vec3 u_skyCol;
    uniform vec3 u_gndCol;
    varying vec3 v_norm;
    varying vec3 v_col;
    void main() {
      vec3 n = normalize(v_norm);
      float ndl = max(dot(n, u_sunDir), 0.0);
      float hemi = n.z * 0.5 + 0.5;
      vec3 amb = mix(u_gndCol, u_skyCol, hemi);
      vec3 lit = v_col * (amb * 0.60 + u_sunCol * ndl * 0.58);
      float rim = pow(max(dot(n, normalize(u_sunDir + vec3(0.0, 0.0, 0.85))), 0.0), 12.0) * 0.10;
      float light = step(1.05, max(v_col.r, max(v_col.g, v_col.b)));
      gl_FragColor = vec4(min(mix(lit + u_sunCol * rim, v_col, light), vec3(1.0)), 1.0);
      #ifdef DISTRICT
      // Match the old muted flat roofs. A small directional change in
      // brightness defines the pitch without changing the material hue.
      if(n.z>.88) gl_FragColor.rgb=v_col*(1.0+.37*dot(n.xy,normalize(vec2(-.6,.8))));
      if (v_fade < .01) discard;
      gl_FragColor *= v_fade;
      #endif
    }
  `;

  function hex(h) {
    const v = parseInt(h.slice(1), 16);
    return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
  }
  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function makeProgram(gl,district=false) {
    const prefix=district?'#define DISTRICT\n':'';
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, prefix+VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, prefix+FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return {
      prog: p,
      uDistrict:district?gl.getUniformLocation(p,'u_district'):null,
      aPos: gl.getAttribLocation(p, 'a_pos'),
      aNorm: gl.getAttribLocation(p, 'a_norm'),
      aCol: gl.getAttribLocation(p, 'a_col'),
      uMvp: gl.getUniformLocation(p, 'u_mvp'),
      uSunDir: gl.getUniformLocation(p, 'u_sunDir'),
      uSunCol: gl.getUniformLocation(p, 'u_sunCol'),
      uSkyCol: gl.getUniformLocation(p, 'u_skyCol'),
      uGndCol: gl.getUniformLocation(p, 'u_gndCol')
    };
  }

  let originMC = null;
  function getOrigin() {
    if (!originMC) {
      const mc = maplibregl.MercatorCoordinate.fromLngLat(ORIGIN, 0);
      originMC = { ox: mc.x, oy: mc.y, oz: mc.z, s: mc.meterInMercatorCoordinateUnits() };
    }
    return originMC;
  }

  // Exact Float64 multiplication of MapLibre mainMatrix * translate(origin) * scale(s, -s, s)
  const mvpOut = new Float32Array(16);
  function computeMVP(arg) {
    const M = arg?.defaultProjectionData?.mainMatrix || arg;
    const { ox, oy, oz, s } = getOrigin();
    for (let r = 0; r < 4; r++) {
      mvpOut[r]      = M[r] * s;
      mvpOut[4 + r]  = M[4 + r] * (-s);
      mvpOut[8 + r]  = M[8 + r] * s;
      mvpOut[12 + r] = M[r] * ox + M[4 + r] * oy + M[8 + r] * oz + M[12 + r];
    }
    return mvpOut;
  }

  // Dynamic mesh builder in local meters relative to ORIGIN (sub-millimeter Float32 precision!)
  class MeshBuilder {
    constructor(cap = 65536) {
      this.data = new Float32Array(cap);
      this.len = 0;
    }
    ensure(extra) {
      if (this.len + extra <= this.data.length) return;
      const next = new Float32Array(Math.max(this.data.length * 2, this.len + extra));
      next.set(this.data);
      this.data = next;
    }
    reset() { this.len = 0; }
    // Anchor local coordinate frame (meters: +x East, +y North, +z Up, rotated CCW by rotDeg)
    frame(lon, lat, rotDeg = 0) {
      const { ox, oy, oz, s } = getOrigin();
      const mc = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], 0);
      const r = rotDeg * Math.PI / 180;
      this.lx = (mc.x - ox) / s;
      this.ly = -(mc.y - oy) / s;
      this.lz = (mc.z - oz) / s;
      this.cs = Math.cos(r); this.sn = Math.sin(r);
    }
    toLocal(x, y, z) {
      return [this.lx + x * this.cs - y * this.sn, this.ly + x * this.sn + y * this.cs, this.lz + z];
    }
    tri(a, b, c, col) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const rnx = nx * this.cs - ny * this.sn, rny = nx * this.sn + ny * this.cs;
      const wa = this.toLocal(a[0], a[1], a[2]);
      const wb = this.toLocal(b[0], b[1], b[2]);
      const wc = this.toLocal(c[0], c[1], c[2]);
      this.ensure(27);
      const d = this.data; let i = this.len;
      d[i++] = wa[0]; d[i++] = wa[1]; d[i++] = wa[2]; d[i++] = rnx; d[i++] = rny; d[i++] = nz; d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2];
      d[i++] = wb[0]; d[i++] = wb[1]; d[i++] = wb[2]; d[i++] = rnx; d[i++] = rny; d[i++] = nz; d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2];
      d[i++] = wc[0]; d[i++] = wc[1]; d[i++] = wc[2]; d[i++] = rnx; d[i++] = rny; d[i++] = nz; d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2];
      this.len = i;
    }
    quad(a, b, c, d, col) {
      this.tri(a, b, c, col);
      this.tri(a, c, d, col);
    }
    box(cx, cy, z0, w, d, z1, col, topCol = col) {
      const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2;
      const p000 = [x0, y0, z0], p100 = [x1, y0, z0], p110 = [x1, y1, z0], p010 = [x0, y1, z0];
      const p001 = [x0, y0, z1], p101 = [x1, y0, z1], p111 = [x1, y1, z1], p011 = [x0, y1, z1];
      this.quad(p000, p100, p101, p001, col);
      this.quad(p100, p110, p111, p101, col);
      this.quad(p110, p010, p011, p111, col);
      this.quad(p010, p000, p001, p011, col);
      this.quad(p001, p101, p111, p011, topCol);
    }
    gableX(cx, cy, zEave, zRidge, w, d, roofCol, gableCol) {
      const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - d / 2, y1 = cy + d / 2;
      const s0 = [x0, y0, zEave], s1 = [x1, y0, zEave], n0 = [x0, y1, zEave], n1 = [x1, y1, zEave];
      const r0 = [x0, cy, zRidge], r1 = [x1, cy, zRidge];
      this.quad(s0, s1, r1, r0, roofCol);
      this.quad(n1, n0, r0, r1, roofCol);
      this.tri(s0, r0, n0, gableCol);
      this.tri(s1, n1, r1, gableCol);
    }
    ring(cx, cy, rad, z, sides, offset = Math.PI / sides) {
      const pts = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + offset;
        pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, z]);
      }
      return pts;
    }
    loft(r0, r1, col, capTop = false, topCol = col) {
      const n = r0.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.quad(r0[i], r0[j], r1[j], r1[i], col);
      }
      if (capTop) this.cap(r1, topCol);
    }
    cap(r, col) {
      let cx = 0, cy = 0, cz = 0;
      for (const p of r) { cx += p[0]; cy += p[1]; cz += p[2]; }
      const c = [cx / r.length, cy / r.length, cz / r.length];
      for (let i = 0; i < r.length; i++) this.tri(r[i], r[(i + 1) % r.length], c, col);
    }
    cone(r, apex, col) {
      for (let i = 0; i < r.length; i++) this.tri(r[i], r[(i + 1) % r.length], apex, col);
    }
    sphere(cx, cy, cz, rad, col) {
      const rings = 5, segs = 8;
      let prev = null;
      for (let i = 1; i < rings; i++) {
        const phi = (i / rings) * Math.PI;
        const r = Math.sin(phi) * rad, z = cz - Math.cos(phi) * rad;
        const cur = this.ring(cx, cy, r, z, segs, 0);
        if (i === 1) this.cone(cur.slice().reverse(), [cx, cy, cz - rad], col);
        else this.loft(prev, cur, col);
        prev = cur;
      }
      this.cone(prev, [cx, cy, cz + rad], col);
    }
  }

  function buildMonumentMesh(dark) {
    const m = new MeshBuilder(96000);
    const C = dark ? {
      marble: hex('#ffe4b1'), marbleDim: hex('#afa99d'), green: hex('#224b3c'),
      dome: hex('#c25836'), domeDark: hex('#a64526'), rib: hex('#ebe6da'),
      gold: hex('#e6b848'), stone: hex('#a3937c'), stoneDark: hex('#867763'),
      roof: hex('#b55739'), roofB: hex('#c86c48'), shopA: hex('#cc9e70'), shopB: hex('#bc865e'), shopC: hex('#d8b890'),
      window: [1.45,.86,.38]
    } : {
      marble: hex('#f6f3eb'), marbleDim: hex('#e6e0d2'), green: hex('#265242'),
      dome: hex('#d4603a'), domeDark: hex('#bc4c29'), rib: hex('#ffffff'),
      gold: hex('#f0be3e'), stone: hex('#cfbc9e'), stoneDark: hex('#b59f80'),
      roof: hex('#cb6340'), roofB: hex('#d97852'), shopA: hex('#e5b988'), shopB: hex('#d69c6c'), shopC: hex('#eee0c2'),
      window: hex('#374b49')
    };

    // Local dimensions in metres. Anchors follow the OpenFreeMap building outlines.
    // Ornament goes in a second range of the same buffer and never casts duplicate shadows.
    const f=new MeshBuilder(), pi=Math.PI, oct=Math.cos(pi/8);
    const frame=(...args)=>{ m.frame(...args); f.frame(...args); };
    const rose=hex('#c78275'), inlay=hex('#42635a'), recess=hex('#263536');
    const glass=dark ? hex('#543e32') : hex('#435858');
    const bronze=hex('#846039'), ash=hex('#937960'), cream=hex('#fff3da');
    const pair=[-1,1];
    function band(x,y,r,z,h,col,top=col) {
      m.loft(m.ring(x,y,r,z,8),m.ring(x,y,r,z+h,8),col,true,top);
    }
    // A wall's horizontal axis turns counterclockwise from east. Positive relief faces out.
    function wall(x,y,a=0) {
      const c=Math.cos(a),s=Math.sin(a);
      const p=(u,z,d=.08)=>[x+c*u+s*d,y+s*u-c*d,z];
      function panel(u,z,w,h,col,d=.08) {
        f.quad(p(u-w/2,z,d),p(u+w/2,z,d),p(u+w/2,z+h,d),p(u-w/2,z+h,d),col);
      }
      function arch(u,z,w,h,col,d=.12,pointed=false) {
        const r=w/2, rise=pointed?w*.82:r, spring=z+h-rise;
        panel(u,z,w,spring-z,col,d);
        const pts=[];
        for(let j=0;j<=12;j++) {
          const t=j*pi/12;
          pts.push(p(u+r*Math.cos(t),spring+rise*Math.sin(t)*(pointed?1-.32*Math.abs(Math.cos(t)):1),d));
          if(j) f.tri(p(u,spring,d),pts[j-1],pts[j],col);
        }
      }
      function eye(u,z,r,detail=false) {
        const circle=(radius,d,col)=>f.cap(Array.from({length:24},(_,i)=>
          p(u+radius*Math.cos(i*pi/12),z+radius*Math.sin(i*pi/12),d)),col);
        circle(r,.19,inlay); circle(.88*r,.24,C.rib); circle(.74*r,.28,glass);
        if(detail) {
          for(let j=0;j<12;j++) {
            const point=t=>p(u+r*.76*Math.cos(t),z+r*.76*Math.sin(t),.32);
            f.tri(p(u,z,.32),point(j*pi/6-.054),point(j*pi/6+.054),C.marble);
          }
          circle(.23*r,.36,C.marble); circle(.13*r,.4,rose);
        }
      }
      function lancet(u,z,w,h,n=1,col=glass) {
        arch(u,z,w,h,inlay,.13,true);
        arch(u,z+.28,w-.46,h-.68,C.marble,.18,true);
        arch(u,z+.48,w-.9,h-1.18,col,.23,true);
        for(let i=1;i<n;i++) panel(u+(i/n-.5)*(w-.9),z+.45,.25,h-w*.64,C.rib,.28);
        if(n>1) eye(u,z+h-w*.36,w*.135);
        panel(u,z-.18,w+.35,.32,C.marbleDim,.29);
      }
      return {p,panel,arch,eye,lancet};
    }
    function sides(x,y,w,d,draw) {
      for(let i=0;i<4;i++) {
        const a=i*pi/2, r=(i%2?w:d)/2;
        draw(wall(x+Math.sin(a)*r,y-Math.cos(a)*r,a),i%2?d:w,i);
      }
    }
    function octagon(x,y,r,draw) {
      for(let i=0;i<8;i++) {
        const a=i*pi/4;
        draw(wall(x+r*oct*Math.sin(a),y-r*oct*Math.cos(a),a),i);
      }
    }
    function facade(x,w,side,high) {
      const face=wall(x,0,-pi/2), {panel,arch,eye,p}=face;
      for(const z of [1,12.6,14,side-1]) panel(0,z,w,.56,inlay);
      for(const y of [0,-w*.355,w*.355]) {
        const central=y===0, span=central?w*.45:w*.275, h=central?high:side;
        m.gableX(x+1.3,-y,h,h+span*.39,2.6,span,C.green,C.marble);
        for(const sign of pair) {
          const u=y+sign*(span/2-.55);
          panel(u,0,.92,h,inlay);
          panel(u,0,.38,h,rose,.12);
          m.box(x,-u,0,.82,.82,h+1.2,C.marble);
          m.cone(m.ring(x,-u,.68,h+1.2,4),[x,-u,h+3.5],C.rib);
          f.tri(p(y,h+span*.34),p(y+sign*span*.44,h),p(y,h),inlay);
          f.tri(p(y,h+span*.27,.12),p(y+sign*span*.34,h,.12),p(y,h,.12),C.marble);
        }
        const door=central?8:5.6;
        arch(y,0,door+2,door+5,inlay,.17,true);
        arch(y,0,door+1,door+4,C.rib,.22,true);
        arch(y,0,door,door+3,rose,.27,true);
        arch(y,0,door-1,door+2,recess,.31,true);
        panel(y,0,door-1.5,door-.6,bronze,.38);
        panel(y,0,.18,door-.6,C.gold,.42);
        eye(y,central?(high+14)/2:(side+14)/2,central?5.2:2.35,true);
        for(let j=-2;j<=2;j++) arch(y+j*span*.157,h-2.9,span*.113,2.55,inlay,.16,true);
      }
    }

    // Santa Maria del Fiore. Four nave bays, stepped aisles and three polygonal tribunes.
    frame(11.256956,43.77312,-1.8);
    m.box(-64,0,0,86,45,23,C.marble);
    m.box(-64,0,23,86,45.6,24,C.green);
    m.box(-64,0,23,86,22,36,C.marble);
    m.gableX(-64,0,36,41,86,23,C.roof,C.marble);
    for(const sign of pair) {
      const a=sign>0?pi:0;
      const low=wall(-65,22.5*sign,a), high=wall(-65,11*sign,a);
      const e=sign*23, r=sign*10.9;
      const ends=sign>0?[-21,-107]:[-107,-21];
      const [a0,a1]=ends;
      m.quad([a0,e,24],[a1,e,24],[a1,r,29],[a0,r,29],C.roofB);
      for(const z of [2,5,7,20,22]) low.panel(0,z,84,.56,inlay);
      for(let i=0;i<4;i++) {
        const u=(i-1.5)*20;
        low.lancet(u,8,4.4,11,2);
        high.eye(u,32.4,2.45);
        m.box(-65+u-10,sign*22.4,0,1.65,1.8,25,C.marbleDim);
        for(const side of pair) low.panel(u+side*7.6,0,.52,23,inlay);
      }
    }
    m.box(-106,0,0,4,45,24,C.marble);
    m.box(-106,0,24,4,20.25,36,C.marble);
    facade(-108,45,24,36);
    for(const [x,y] of [[0,29],[0,-29],[29,0]]) {
      band(x,y,19.6,0,25,C.marble);
      band(x,y,20,25,1.1,inlay);
      octagon(x,y,19.6,w=>{
        w.lancet(0,10,4,13,2);
        for(const u of pair) w.panel(u*6,0,.68,25,inlay);
        for(const z of [3,6,23.8]) w.panel(0,z,15,.54,inlay);
      });
      m.loft(m.ring(x,y,19.8,26.1,8),m.ring(x,y,14,30,8),C.roof);
      band(x,y,14,30,5,C.marble);
      band(x,y,14.4,35,.9,inlay);
      m.loft(m.ring(x,y,14.4,35.9,8),m.ring(x,y,10,41,8),C.roofB);
      m.cone(m.ring(x,y,10,41,8),[x,y,44],C.roof);
    }
    band(0,0,28.4,0,41,C.marbleDim);
    band(0,0,29,41,1.5,inlay);
    band(0,0,28.4,42.5,11.5,C.marble);
    octagon(0,0,28.4,w=>{
      w.eye(0,48.3,4.1,true);
      for(const u of pair) w.panel(9.6*u,42.5,.85,11.5,rose);
    });
    band(0,0,29,54,1.1,C.marbleDim);
    // Pointed profile with a vertical spring and eight raised white ribs.
    const domeRings=[],segs=18;
    for(let i=0;i<=segs;i++) {
      const t=i/segs;
      domeRings.push(m.ring(0,0,5+22.4*(1-t*t),55.1+37*t,8));
      if(i) m.loft(domeRings[i-1],domeRings[i],C.dome);
    }
    // 8 Continuous Sweeping White Carrara Marble Ribs
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      const nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx;
      for (let i = 0; i < segs; i++) {
        const p0 = domeRings[i][k], p1 = domeRings[i + 1][k];
        const hw0 = 0.95 * (1 - i / (segs * 1.9)), hw1 = 0.95 * (1 - (i + 1) / (segs * 1.9));
        const out = 0.8;
        const aL = [p0[0] + nx * out - tx * hw0, p0[1] + ny * out - ty * hw0, p0[2]];
        const aR = [p0[0] + nx * out + tx * hw0, p0[1] + ny * out + ty * hw0, p0[2]];
        const bR = [p1[0] + nx * out + tx * hw1, p1[1] + ny * out + ty * hw1, p1[2]];
        const bL = [p1[0] + nx * out - tx * hw1, p1[1] + ny * out - ty * hw1, p1[2]];
        const iL = [p0[0] - tx * hw0, p0[1] - ty * hw0, p0[2]];
        const iR = [p0[0] + tx * hw0, p0[1] + ty * hw0, p0[2]];
        const jR = [p1[0] + tx * hw1, p1[1] + ty * hw1, p1[2]];
        const jL = [p1[0] - tx * hw1, p1[1] - ty * hw1, p1[2]];
        m.quad(aL, aR, bR, bL, C.rib);
        m.quad(iL, aL, bL, jL, C.marbleDim);
        m.quad(aR, iR, jR, bR, C.marbleDim);
      }
    }

    band(0,0,5.8,92.1,2,C.marbleDim);
    band(0,0,4.3,94.1,10.9,C.rib);
    octagon(0,0,4.3,w=>w.arch(0,95,1.6,8,glass));
    for(const [x,y] of m.ring(0,0,5,94,8)) {
      m.loft(m.ring(x,y,1.45,93,6),m.ring(x*.85,y*.85,.68,104.8,6),C.marble);
    }
    band(0,0,4.8,105,1,C.marble);
    m.cone(m.ring(0,0,4.6,106,8),[0,0,112.4],C.rib);
    m.sphere(0,0,113,1.24,C.gold);
    m.box(0,0,114,.26,.26,116.5,C.gold);
    m.box(0,0,115.4,2,.26,115.7,C.gold);

    // Giotto's bell tower. Continuous corner piers and three tiers of tracery.
    frame(11.255695,43.77285,-1.8);
    m.box(0,0,0,14.8,14.8,81,C.marble);
    for(const z of [1,15,31,46,62,79]) {
      m.box(0,0,z,15.65,15.65,z+.82,C.green);
      m.box(0,0,z+.82,15.9,15.9,z+1.42,C.rib);
    }
    for(const x of pair) for(const y of pair) {
      band(x*6.87,y*6.87,1.26,0,81,C.marbleDim);
      for(const z of [1,15,31,46,62,79]) band(x*6.87,y*6.87,1.39,z,.75,inlay);
    }
    sides(0,0,14.8,14.8,w=>{
      for(const u of pair) {
        w.panel(u*5.96,0,.62,80,inlay);
        w.panel(u*5.45,0,.38,80,rose);
        for(const z of [33.5,48.6]) w.lancet(u*2.72,z,4.92,z<40?11.6:12.5,2,recess);
      }
      w.lancet(0,64.3,9.72,14.1,3,recess);
      for(let i=-2;i<=2;i++) {
        const u=i*2.1;
        for(const z of [3,9,18,24]) {
          w.panel(u,z,1.88,5.15,inlay);
          w.panel(u,z+.24,1.43,4.66,C.rib,.14);
          w.arch(u,z+.6,1.05,3.9,z<17?rose:C.stoneDark,.19,true);
        }
      }
    });
    m.box(0,0,80.5,16.6,16.6,82,C.marbleDim);
    m.box(0,0,82,17.5,17.5,82.9,C.rib,C.stoneDark);
    for(const s of pair) {
      m.box(s*8.25,0,82.9,.55,17,84.7,C.marble);
      m.box(0,s*8.25,82.9,17,.55,84.7,C.marble);
      for(let i=-6;i<=6;i++) {
        f.box(s*7.95,i*1.23,79.2,.92,.61,82,C.marble);
        f.box(i*1.23,s*7.95,79.2,.61,.92,82,C.marble);
      }
    }

    // Baptistery. Three bronze gates and an octagonal marble pavilion roof.
    frame(11.255055,43.773145,-1.8);
    band(0,0,18.45,0,25,C.marble);
    for(const z of [1,9,19,24.5]) band(0,0,18.84,z,.84,inlay);
    octagon(0,0,18.45,(w,i)=>{
      for(const u of [-4.4,0,4.4]) {
        w.panel(u,1.8,4,7,inlay);
        w.panel(u,2.2,3.3,6.16,C.rib,.13);
        w.arch(u,10,4.32,8.65,inlay);
        w.arch(u,10,3.59,8.11,C.marble,.18);
        w.panel(u,11,1.89,4.34,glass,.25);
        w.panel(u,20,3.92,3.98,inlay);
        w.panel(u,20.44,3.1,3.12,C.marble,.16);
      }
      if([0,2,4].includes(i)) {
        w.panel(0,0,4.7,8,bronze,.24);
        for(const s of pair) for(let j=0;j<5;j++) w.panel(s*1.06,j*1.48+.24,1.76,1.25,i===2?C.gold:C.stoneDark,.32);
      }
    });
    m.box(-18,0,0,4,13,19,C.marble);
    m.loft(m.ring(0,0,18.9,25.34,8),m.ring(0,0,2.8,32.8,8),C.rib);
    band(0,0,2.8,32.8,3.6,C.marble);
    octagon(0,0,2.8,w=>w.arch(0,33.2,1.12,2.68,glass));
    m.cone(m.ring(0,0,3,36.4,8),[0,0,39],C.rib);
    m.sphere(0,0,39.3,.53,C.gold);

    // Palazzo Vecchio, rusticated walls, corbels, crenellations and Arnolfo's tower.
    function crown(x,y,w,d,z,n) {
      m.box(x,y,z,w+2,d+2,z+4,C.stoneDark,C.stone);
      for(const sign of pair) for(let j=0;j<n;j++) {
        const t=(j+.5)/n-.5;
        m.box(x+t*w,y+sign*d/2,z+4,w/n*.61,1.28,z+6,C.stone);
        m.box(x+sign*w/2,y+t*d,z+4,1.28,d/n*.61,z+6,C.stone);
        f.box(x+t*w,y+sign*d/2,z-2.2,.91,1.95,z,C.stoneDark);
        f.box(x+sign*w/2,y+t*d,z-2.2,1.95,.91,z,C.stoneDark);
      }
    }
    frame(11.256245,43.7693,-12);
    m.box(0,0,0,46,45,30,C.stone);
    crown(0,0,46,45,30,15);
    m.gableX(2,0,34.1,39,34,32,C.roof,C.stone);
    m.box(45,0,0,46,52,26,C.stone);
    m.gableX(45,0,26,32,46,52,C.roofB,C.stone);
    sides(0,0,46,45,(w,width,i)=>{
      for(let j=-4;j<=4;j++) {
        const u=j*width/10;
        for(const z of [11,21]) {
          w.arch(u,z,3.25,5.57,ash);
          w.arch(u,z+.32,2.72,4.8,glass,.19);
          w.panel(u,z,.28,4.66,C.stone,.26);
        }
        if(i===3 && j===0) w.arch(u,0,4,8,recess);
        else w.panel(u,3,1.36,2.6,recess);
      }
      for(const z of [9.7,19.8,28]) w.panel(0,z,width,.47,ash,.3);
    });
    const tx=-18.5,ty=-5;
    m.box(tx,ty,34,11,11,73,C.stone);
    crown(tx,ty,12,12,73,5);
    sides(tx,ty,11,11,(w,width,i)=>{
      for(const z of [41,49,66]) w.arch(0,z,1.35,3.5,recess);
      if(i===3) {
        w.eye(0,59,4.1);
        for(let j=0;j<12;j++) w.panel(2.57*Math.cos(j*pi/6),58.75+2.57*Math.sin(j*pi/6),.35,.54,C.gold,.34);
        w.panel(0,59,.24,2.34,C.gold,.4);
        w.panel(1,58.9,2,.24,C.gold,.42);
      }
    });
    for(const x of pair) for(const y of pair) m.box(tx+3.3*x,ty+3.3*y,77,1.85,1.85,89,C.stone);
    m.box(tx,ty,88,9,9,89.6,C.stoneDark);
    m.cone(m.ring(tx,ty,6.25,89.6,4),[tx,ty,94.3],C.roof);
    m.box(tx,ty,94,.28,.28,97,C.gold);
    m.sphere(tx,ty,96.4,.74,C.gold);

    // Ponte Vecchio. Clear spans and deck width from the Ministry of Culture's Art Bonus survey.
    frame(11.25314,43.768015,-27.5);
    const deck=8.2;
    // The deck, central passage and river-facing overhangs have different widths.
    for(const [mid,span] of [[-31.55,26.25],[0,28.85],[31.6,26.35]]) {
      const half=span/2,rise=5.6,r=(half*half+rise*rise)/(2*rise);
      const arc=(s,i,offset=0)=>{
        const u=(i/10-1)*half;
        return [s*9.3,mid+u,6.25-r+Math.sqrt(r*r-u*u)+offset];
      };
      for(let j=0;j<20;j++) {
        for(const s of pair) {
          const k=s>0?j:j+1;
          const a=arc(s,k),b=arc(s,k+s);
          m.quad(a,b,[b[0],b[1],deck],[a[0],a[1],deck],C.stone);
          const trim=(i,h)=>{const p=arc(s,i,h);p[0]+=s*.09;return p;};
          f.quad(trim(k,0),trim(k+s,0),trim(k+s,.86),trim(k,.86),j%2?ash:C.stoneDark);
        }
        m.quad(arc(-1,j),arc(-1,j+1),arc(1,j+1),arc(1,j),ash);
      }
    }
    for(const y of [-46,-16.42,16.42,46]) {
      m.box(0,y,0,18.6,4.05,deck,C.stoneDark);
      for(const s of pair) m.loft(m.ring(s*9,y,2.45,0,4,0),m.ring(s*9,y,1.65,5,4,0),C.stone,true);
    }
    m.box(0,0,deck,18.8,96,deck+.56,C.stoneDark,C.stone);
    for(const side of pair) {
      for(const sign of pair) for(let j=0;j<7;j++) {
        const y=sign*(13+j*5.6);
        const depth=6.8+(j*3%5)*.59;
        const x=side*(3.5+depth/2), h=side>0?15.8:15.6+(j*5%4)*1.25;
        const col=[C.shopB,C.shopC,C.shopA,cream][(j+(sign+1))%4];
        m.box(x,y,8.5,depth,5.6,h,col);
        m.gableX(x,y,h,h+1.43,depth+.54,5.78,j%2?C.roof:C.roofB,col);
        const w=wall(side*(3.5+depth),y,side*pi/2);
        for(const u of pair) {
          w.panel(u*1.25,h-3.1,1.18,2.18,glass);
          w.panel(u*1.25,h-3.2,1.52,.22,C.stoneDark,.14);
          const edge=side*(3.5+depth);
          const root=side*9.25;
          const v=y+u*1.76;
          f.box((root+edge)/2,v,8.08,Math.abs(edge-root),.42,8.56,ash);
          f.quad([root,v-.18,6.68],[edge,v-.18,8.1],[edge,v+.18,8.1],[root,v+.18,6.68],ash);
        }
        if(j%2===0) f.box(x,y+1.5,h+.4,.86,.9,h+2.4,C.shopC,C.stoneDark);
      }
      m.box(side*9,0,8.76,.51,20,9.85,C.stone);
    }
    // Vasari corridor, open loggia facing the river and a continuous pitched roof.
    for(const y of [-9.84,-3.28,3.28,9.84]) m.box(7,y,8.76,4.6,.93,15.45,C.shopC);
    for(const y of [-6.56,0,6.56]) {
      for(let i=0;i<12;i++) {
        const p=(x,j)=>[x,y-2.83*Math.cos(j*pi/12),12+2.83*Math.sin(j*pi/12)];
        for(const s of pair) {
          const k=s>0?i:i+1;
          const a=p(7+2.3*s,k),b=p(7+2.3*s,k+s);
          m.quad(a,b,[b[0],b[1],15.45],[a[0],a[1],15.45],C.shopC);
        }
        m.quad(p(4.7,i),p(4.7,i+1),p(9.3,i+1),p(9.3,i),ash);
      }
    }
    m.box(7,0,15.45,4.6,96,20,C.shopC);
    sides(7,0,4.6,96,(w,width)=>{
      if(width>10) for(let j=-11;j<=11;j++) w.arch(j*4,16.6,Math.abs(j)<=1?2.8:1.25,2.28,glass);
    });
    function gableY(x,y,z,top,w,d) {
      const a=[x-w/2,y-d/2,z],b=[x+w/2,y-d/2,z],c=[x+w/2,y+d/2,z],e=[x-w/2,y+d/2,z];
      const l=[x,y-d/2,top],r=[x,y+d/2,top];
      m.quad(a,l,r,e,C.roofB); m.quad(l,b,c,r,C.roof);
      m.tri(a,b,l,C.marble); m.tri(c,e,r,C.marble);
    }
    gableY(7,0,20,21.54,5.42,97);

    function spire(x,y,h,col) {
      m.box(x,y,0,9,9,h-20,C.stone);
      for(const z of [h-39,h-30,h-21]) m.box(x,y,z,9.76,9.76,z+1,col);
      sides(x,y,9,9,w=>{
        for(const z of [h-38,h-29]) w.lancet(0,z+.6,5.5,6.9,3,recess);
      });
      m.cone(m.ring(x,y,6.69,h-20,4),[x,y,h],col);
      for(const i of pair) for(const j of pair)
        m.cone(m.ring(x+4*i,y+4*j,.9,h-20,4),[x+4*i,y+4*j,h-15],C.marble);
    }
    // Santa Maria Novella. Alberti's pediment, paired scrolls and marble sun.
    frame(11.24937,43.77462,2);
    m.box(0,0,0,33,90,16,C.stone);
    gableY(0,0,16,23,34,90);
    m.box(0,0,16,17,91,25,C.stone);
    gableY(0,0,25,29,18,91);
    m.box(0,28,0,59,18,22,C.stone);
    m.gableX(0,28,22,27,59,18,C.roof,C.stone);
    m.box(0,49,0,16,18,21,C.stone);
    m.box(0,-46,0,35,3,16,C.marble);
    m.box(0,-46,16,18,3,27,C.marble);
    const front=wall(0,-47.5);
    for(const z of [1,10,12,15.5]) front.panel(0,z,35,.55,inlay);
    for(let j=-5;j<=5;j++) {
      const u=j*3;
      front.panel(u,12.9,2,2,inlay);
      front.panel(u,13.23,1.3,1.32,C.marble,.16);
      if(Math.abs(j)>1) {
        front.arch(u,1,2.82,8,inlay,.14,true);
        front.arch(u,1,2.28,7.3,Math.abs(j)===4?bronze:C.marble,.18,true);
      }
    }
    front.arch(0,0,8,11,inlay); front.arch(0,0,6.6,10.2,C.stoneDark,.19);
    front.panel(0,0,5.2,7.6,bronze,.24);
    front.eye(0,21.35,3.82,true);
    for(const s of pair) {
      for(const u of [4.9,8.36]) front.panel(s*u,16,.73,11,inlay);
      for(let j=0;j<12;j++) {
        const u=9+j*.66,h=16+9*(1-j/12)**2;
        m.box(s*(u+.33),-46,16,.67,2.9,h,C.marble,inlay);
      }
      front.eye(s*10.83,18.56,1.73,true);
    }
    gableY(0,-46,27,32.6,19,3);
    f.tri(front.p(-9,27),front.p(9,27),front.p(0,32.36),inlay);
    f.tri(front.p(-6.9,27.52,.15),front.p(6.9,27.52,.15),front.p(0,31.75,.15),C.marble);
    front.eye(0,29.21,1.4,true);
    for(const s of pair) {
      const a=s*pi/2;
      const aisle=wall(s*16.5,-14,a), nave=wall(s*8.5,-14,a);
      for(let j=-2;j<=2;j++) {
        aisle.lancet(j*11.4,4,3.8,10.5,2);
        nave.eye(j*11.4,22.45,1.72);
        m.box(s*16.55,-8.3+j*11.4,0,1,1.2,16,C.stoneDark);
      }
    }
    spire(-23,34,69,C.roof);

    // Santa Croce. Long timber nave, lower side aisles and eastern chapels.
    frame(11.2625,43.7685,-29.4);
    m.box(20,0,0,94,40,19,C.stone);
    m.gableX(20,0,19,26,94,41,C.roofB,C.stone);
    m.box(24,0,19,102,21,30,C.stone);
    m.gableX(24,0,30,36.6,102,22,C.roof,C.stone);
    m.box(69,0,0,19,69,26,C.stone);
    gableY(69,0,26,32,20,69);
    for(let j=-2;j<=2;j++) {
      const h=j===0?28:19;
      m.box(83,j*10,0,14,9.9,h,C.stone);
      m.gableX(83,j*10,h,h+4,14,10,C.roof,C.stone);
    }
    for(const s of pair) {
      const w=wall(16,s*20,s===1?pi:0);
      for(let j=-3;j<=3;j++) {
        w.lancet(j*11,5,3.6,12,2);
        m.box(21.5+j*11,s*20,0,1.42,1.48,19,C.stoneDark);
      }
    }
    m.box(-27,0,0,3,41,21,C.marble);
    m.box(-27,0,21,3,18.45,31,C.marble);
    facade(-28.5,41,21,31);
    // Six-pointed marble motif on Santa Croce's central tympanum.
    const west=wall(-28.5,0,-pi/2);
    for(const sign of pair) for(let j=0;j<3;j++) {
      const pt=(k,r)=>west.p(r*Math.sin(k*2*pi/3),33.5+sign*r*Math.cos(k*2*pi/3),.44);
      f.quad(pt(j,2.14),pt(j+1,2.14),pt(j+1,1.56),pt(j,1.56),C.rib);
    }
    spire(86,-22,78,C.rib);

    // Palazzo Pitti. Stepped rusticated front and courtyard facing Boboli.
    frame(11.25005,43.76518,31.6);
    function pitti(x,y,w,h,n) {
      m.box(x,y,0,w,24,h,C.stone);
      m.gableX(x,y,h,h+4.6,w+1,25,C.roof,C.stone);
      for(const s of pair) {
        const face=wall(x,y+s*12,s>0?pi:0);
        for(let z=1;z<h;z+=1.6) face.panel(0,z,w,.12,C.stoneDark);
        for(let level=0;level<h-6;level+=11) {
          face.panel(0,level+10,w,.78,ash,.26);
          for(let i=0;i<n;i++) {
            const u=((i+.5)/n-.5)*w;
            face.arch(u,level+1,5.3,8.1,ash,.15);
            face.arch(u,level+1.55,4.2,7,C.stoneDark,.21);
            face.arch(u,level+1.8,3.15,6.28,glass,.28);
            face.panel(u,level+1.8,.21,5.88,C.stone,.35);
          }
        }
        if(h>30) face.arch(0,0,5.72,9.38,recess,.44);
      }
    }
    pitti(-18,5,107,33,13);
    for(const s of pair) {
      pitti(-18+s*84,5,61,22,7);
      m.box(-18+37*s,-27,0,19,40,24,C.stone);
      gableY(-18+37*s,-27,24,29,20,41);
      m.box(-18+105*s,24,0,19,25,16,C.stone);
      gableY(-18+105*s,24,16,20,20,26);
    }
    // Artemio Franchi. The historic bowl follows the mapped D-shaped
    // footprint, with a tight bend on the grandstand side. Local +Y is NE.
    frame(11.28274,43.78078,-37.4);
    const concrete=hex('#ded4c2'),stone=hex('#a9a295'),violet=hex('#756297');
    const seat=hex('#8876a6'),turf=hex('#519263'),chalk=hex('#f3f0dd');
    function bowl(t,z) {
      const points=[],width=38+35*t,depth=74+61*t;
      for(let k=0;k<4;k++) {
        const signX=k===0||k===3?1:-1,signY=k<2?1:-1;
        const r=signX>0?31+35*t:17+5*t;
        for(let j=0;j<=10;j++) {
          const angle=(k+j/10)*pi/2;
          // The old north parterre is removed. Recess the inside edge
          // beneath the new stand, retaining the original outer perimeter.
          const inset=signY>0 ? Math.max(0,1-t) : 0;
          const bend=r+inset*(signX>0?10:22);
          points.push([signX*(width+9*inset-bend)+bend*Math.cos(angle),
            signY*(depth+25*inset-bend)+bend*Math.sin(angle),z]);
        }
      }
      return points;
    }
    function tier(lo,hi,z0,z1,color) {
      const a=bowl(lo,z0),b=bowl(hi,z1);
      for(let i=0;i<a.length;i++) {
        const j=(i+1)%a.length;
        m.quad(a[i],b[i],b[j],a[j],i<21 && hi<=1 ? stone : color);
      }
    }
    m.loft(bowl(1,0),bowl(1,16.8),stone);
    m.loft(bowl(0,0).reverse(),bowl(0,5.35).reverse(),concrete);
    m.cap(bowl(0,.32),turf);
    for(let i=0;i<14;i++) {
      const t=i/14,z=5.35+i*.81;
      tier(t,t+1/14,z,z+.81,i===6?concrete:i%2?violet:seat);
    }
    tier(.975,1.02,16.85,16.85,concrete);
    m.loft(bowl(1.02,15.85),bowl(1.02,16.85),concrete);
    // Radial aisles and the rhythm of exposed concrete piers.
    const low=bowl(0,5.48),high=bowl(1,16.94);
    const along=(ring,i,t)=>ring[i].map((v,j)=>v+(ring[(i+1)%ring.length][j]-v)*t);
    for(let i=0;i<low.length;i++) {
      const steps=i%11===10?(i===10||i===32?4:9):1;
      for(let j=0;j<steps;j++) {
        const t=j/steps,[x,y]=along(high,i,t);
        f.box(x,y,0,1.65,1.65,16.1,concrete);
        if(steps===1 && i%2)continue;
        const end=t+(steps===1 ? .105:.095/steps);
        f.quad(along(low,i,t),along(high,i,t),along(high,i,end),along(low,i,end),concrete);
      }
    }
    for(let i=0;i<low.length;i++) {
      const j=(i+1)%low.length;
      f.quad(high[i],high[j],[high[j][0],high[j][1],17.72],[high[i][0],high[i][1],17.72],cream);
    }
    // Alternating grass strips and regulation football markings.
    for(let i=0;i<14;i++)m.box(0,-48.75+i*7.5,.32,68,7.5,.42,i%2?turf:hex('#599968'));
    function line(x,y,w,d) {m.box(x,y,.42,w,d,.51,chalk);}
    line(0,0,68,.36);
    for(const s of pair) {
      line(34*s,0,.35,105);line(0,52.5*s,68,.35);
      for(const [w,d] of [[40.32,16.5],[18.32,5.5]]) {
        line(0,(52.5-d)*s,w,.32);
        for(const j of pair)line(w*j/2,(52.5-d/2)*s,.32,d);
      }
      line(0,s*41.5,.64,.64);
      for(const j of pair)f.box(3.66*j,s*52.5,.43,.28,.28,2.9,chalk);
      f.box(0,s*52.5,2.8,7.6,.28,3.08,chalk);
    }
    const circle=m.ring(0,0,9.33,.54,40),inside=m.ring(0,0,8.97,.54,40);
    for(let i=0;i<40;i++)m.quad(inside[i],circle[i],circle[(i+1)%40],inside[(i+1)%40],chalk);
    // Cantilevered grandstand canopy. Keep the leading edge free of posts.
    for(let y=-48;y<=48;y+=8) {
      m.box(-70,y,15,1.6,1.2,24,concrete);
      f.box(-62,y,22.9,18,1,24.2,stone);
    }
    m.box(-63,0,24,22,100,25.15,concrete,cream);
    for(let y=-48;y<=48;y+=8)f.box(-63,y,25.15,22,.42,25.57,concrete);
    // December 2026 snapshot. +Y faces Fiesole and +X faces Maratona.
    // The panel boundary on the unfinished return is illustrative.
    const steel=hex('#596874'),edge=hex('#b8c5c9'),seam=hex('#8d9ca6');
    const sheet=hex('#acbbc3'),sheetAlt=hex('#b4c1c8'),under=hex('#465364');
    // New Fiesole terrace ahead of Nervi's retained curve. Approximate
    // envelope from the municipal sections and plan, sheets 23–25.
    const steps=hex('#bcb9b2'),riser=hex('#c8c5bd'),voidCol=hex('#42484b');
    const frontY=61,backY=112,rows=48;
    const rowY=i=>frontY+(backY-frontY)*i/rows;
    const rowZ=i=>1.25+i*.475;
    const halfSpan=i=>34.5+Math.min(i,13)*.77-Math.max(0,i-23)*.21;
    for(let i=0;i<rows;i++) {
      const y=rowY(i),next=rowY(i+1),z=rowZ(i),w=halfSpan(i),v=halfSpan(i+1);
      m.quad([-w,y,z-.48],[w,y,z-.48],[w,y,z],[-w,y,z],riser);
      m.quad([-w,y,z],[w,y,z],[v,next,z],[-v,next,z],steps);
      for(const s of pair) {
        const x=w*s,u=v*s;
        m.quad([x,y,0],[u,next,0],[u,next,z],[x,y,z],stone);
      }
    }
    m.box(0,backY,0,halfSpan(rows)*2,.65,rowZ(rows),stone);
    m.box(0,frontY,.32,69,.45,1.5,steel);
    // Access tunnels, concrete cheeks and stair aisles.
    for(const x of [-28,-10,10,28]) {
      for(const i of [10,30]) {
        const y=rowY(i),z=rowZ(i);
        f.box(x,y+1.8,z-.64,4.5,4,z+.85,voidCol,voidCol);
        for(const s of pair)f.box(x+s*2.4,y+1.8,z-.7,.35,4.4,z+1.34,concrete);
      }
      for(const i of [0,15,35]) {
        const j=i===0?10:i===15?30:48;
        f.quad([x-.69,rowY(i),rowZ(i)+.09],[x+.69,rowY(i),rowZ(i)+.09],
          [x+.69,rowY(j),rowZ(j)+.09],[x-.69,rowY(j),rowZ(j)+.09],concrete);
      }
    }
    // Connect the lateral terraces to the sloping concrete flanks.
    for(const s of pair) {
      m.quad([34.5*s,61,.4],[39*s,50,4.9],[48*s,61,5.48],[44*s,75,7.4],stone);
    }
    // Temporary risers and the unfinished front apron seen from pitch level.
    for(let x=-30;x<=30;x+=10) {
      f.box(x,59.7,.45,8.8,1.6,1.88,stone,concrete);
      f.box(x,58.87,.46,7.6,.14,1.55,voidCol);
    }
    const roofStart=[m.len/9,f.len/9];
    const soffit=29,deckTop=32.6,towerEnd=6,claddingEnd=32;
    function canopy(x0,x1,y0,y1,across) {
      const width=x1-x0,depth=y1-y0,cx=(x0+x1)/2,cy=(y0+y1)/2;
      const run=across?width:depth,panels=Math.ceil(run/6),step=run/panels;
      // Shallow metal skin over open-web steel, rather than a solid slab.
      m.quad([x0,y0,deckTop-.8],[x0,y1,deckTop-.8],[x1,y1,deckTop-.8],[x1,y0,deckTop-.8],under);
      for(let x=x0+2;x<x1;x+=7) {
        f.box(x,cy,soffit,.38,depth,soffit+.46,steel);
        for(let y=y0;y<y1-.01;y+=6) {
          const mid=Math.min(y+3,y1),end=Math.min(y+6,y1);
          f.quad([x,y,29],[x,mid,31.45],[x,mid,31.8],[x,y,29.35],edge);
          if(end>mid)f.quad([x,mid,31.45],[x,end,29],[x,end,29.35],[x,mid,31.8],edge);
        }
      }
      m.box(cx,cy,deckTop-.8,width+.36,depth+.36,deckTop+.06,edge,sheet);
      for(let i=0;i<panels;i++) {
        const u=(i+.5)*step;
        f.box(across?x0+u:cx,across?cy:y0+u,deckTop+.06,
          across?step:width,across?depth:step,deckTop+.16,i%2?sheet:sheetAlt);
        if(i)f.box(across?x0+i*step:cx,across?cy:y0+i*step,deckTop+.16,
          across ? .21 : width,across?depth:.21,deckTop+.28,seam);
      }
    }
    canopy(-78,80,69,143,true);
    canopy(-78,-40,50,69,false);
    canopy(40,80,claddingEnd,69,false);
    // Projecting leading edge over the first rows, with exposed purlins.
    for(let y=60;y<=69;y+=1.5)f.box(0,y,31.53,80,.32,32,edge);
    for(let x=-40;x<=40;x+=5) {
      m.box(x,64.5,30.86,.45,9,31.55,steel,edge);
      if(x%10===0)f.box(x,60,30.16,3,.45,30.86,dark?[1.12,1.09,.94]:cream);
    }
    m.box(0,60,31.32,80,.53,32.15,edge);
    for(const x of [-40,40])m.box(x,61,0,1.44,1.44,31.8,steel);
    // The last two bays stop short of the tower, with open-web steel
    // girders instead of an opaque sheet over the unfinished stand.
    for(const x of [40,50,60,70,80]) {
      for(const z of [soffit,deckTop-.48])
        m.box(x,(claddingEnd+towerEnd)/2,z,.66,claddingEnd-towerEnd,z+.48,steel,edge);
      for(let i=0;i<6;i++) {
        const a=towerEnd+i*(claddingEnd-towerEnd)/6,b=towerEnd+(i+1)*(claddingEnd-towerEnd)/6;
        const z0=i%2?deckTop-.48:soffit,z1=i%2?soffit:deckTop-.48;
        f.quad([x,a,z0],[x,b,z1],[x,b,z1+.45],[x,a,z0+.45],edge);
      }
    }
    for(const y of [towerEnd,19,claddingEnd]) {
      m.box(60,y,soffit,40,.7,soffit+.64,steel);
      m.box(60,y,deckTop-.64,40,.7,deckTop,edge);
      for(let x=40;x<=80;x+=10)f.box(x,y,soffit,.6,.6,deckTop,steel);
    }
    for(let y=towerEnd;y<claddingEnd;y+=3.25)f.box(60,y,deckTop,40,.25,deckTop+.28,seam);
    // Edge trusses remain visible below the cladding from street level.
    for(const x of [-76,77]) {
      const start=x<0?53:claddingEnd;
      for(let i=0;i<12;i++) {
        const y=start+(136-start)*i/12, next=start+(136-start)*(i+1)/12;
        const a=i%2?28.9:24.2,b=i%2?24.2:28.9;
        f.quad([x,y,a],[x,next,b],[x,next,b+.58],[x,y,a+.58],edge);
      }
      f.box(x,(start+136)/2,23.9,.82,136-start,24.55,steel,edge);
    }
    for(const y of [82,103,124])f.box(1,y,deckTop+.16,158,.35,deckTop+.31,seam);
    // Rear supports and perimeter beams leave the pitch sightlines clear.
    for(const x of [-70,-43,-16,16,43,70])m.box(x,136,0,2.2,2.2,soffit,steel);
    for(const y of [12,39,66,93,120])m.box(77,y,0,2.1,2.1,soffit,steel);
    for(const y of [57,90,120])m.box(-76,y,0,2.1,2.1,soffit,steel);
    m.box(0,136,27.3,144,2.4,soffit,steel);
    m.box(77,71,27.3,2.4,130,soffit,steel);
    m.box(-76,93,27.3,2.4,83,soffit,steel);

    const roofEnd=[m.len/9,f.len/9];
    // Maratona tower, glazing and the flagpole.
    m.box(69,0,0,9,9,54.4,concrete);
    m.box(69,0,54.4,10,10,55,cream);
    for(const s of pair) {
      m.box(69+s*4.55,0,18,.28,5.6,53,glass);
      m.box(69,4.55*s,18,5.6,.28,53,glass);
      for(const j of [-1,0,1]) {
        f.box(69+s*4.7,j*1.58,18,.25,.26,53,cream);
        f.box(69+j*1.58,s*4.7,18,.26,.25,53,cream);
      }
    }
    m.box(69,0,55,.4,.4,63,cream);
    // Three external helical stairs, simplified to open spiral ramps.
    for(const [x,y] of [[79,0],[0,141],[0,-141]]) {
      m.box(x,y,0,2.7,2.7,16.5,concrete);
      const spiral=(i,r,z)=>[x+r*Math.cos(i*pi/12),y+r*Math.sin(i*pi/12),.7+i/3+z];
      for(let i=0;i<48;i++) {
        f.quad(spiral(i,1,0),spiral(i,6,0),spiral(i+1,6,0),spiral(i+1,1,0),concrete);
        f.quad(spiral(i,6,-.45),spiral(i+1,6,-.45),spiral(i+1,6,.67),spiral(i,6,.67),cream);
      }
    }

    const core=m.len/9;
    m.ensure(f.len);
    m.data.set(f.data.subarray(0,f.len),m.len);
    const roofRanges=[[roofStart[0],roofEnd[0]],[core+roofStart[1],core+roofEnd[1]]];
    return {core,roofRanges,verts:m.data.subarray(0,m.len+f.len)};
  }

  // Real-time Tuscan sun direction & color from Florence's local clock (Europe/Rome).
  // Approximate solar elevation from UTC, Florence longitude and seasonal declination.
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  let lightMinute, lightDark, lightValue;
  function sunLighting(dark) {
    const minute = Math.floor(Date.now()/60000);
    if (minute !== lightMinute || dark !== lightDark) {
      lightMinute = minute; lightDark = dark;
      lightValue = solarLight(new Date(), dark);
    }
    return lightValue;
  }
  function solarLight(date, dark) {
    const rad = Math.PI/180, lat = 43.7731*rad;
    const day = (date.getTime()-Date.UTC(date.getUTCFullYear(),0,0))/86400000;
    const decl = 23.44*rad*Math.sin(2*Math.PI*(day-81)/365.25);
    const b = 2*Math.PI*(day-81)/364;
    const correction = 9.87*Math.sin(2*b)-7.53*Math.cos(b)-1.5*Math.sin(b);
    const az = (date.getUTCHours()*60+date.getUTCMinutes()+correction+4*11.255-720)*rad/4;
    const elev = Math.asin(Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.cos(az));
    const isNight = dark || elev < -3*rad, isGolden = elev < 12*rad;
    const sx = -Math.sin(az) * Math.cos(elev), sy = -Math.cos(az) * Math.cos(elev), sz = Math.sin(elev);
    const l = Math.hypot(sx, sy, sz) || 1;
    const dir = isNight ? [0.35, -0.45, 0.82] : [sx / l, sy / l, sz / l];
    if (isNight) return { night:true, dir, sunCol: [0.80, 0.86, 0.96], skyCol: [0.42, 0.54, 0.64], gndCol: [0.24, 0.21, 0.20], mapAz: 210, mapPol: 38 };
    if (isGolden) return { golden:true, dir, sunCol: [1.0, 0.88, 0.70], skyCol: [0.92, 0.88, 0.84], gndCol: [0.72, 0.54, 0.44], mapAz: (180 + az * 180 / Math.PI + 360) % 360, mapPol: 52 };
    return { dir, sunCol: [1.0, 0.96, 0.89], skyCol: [0.88, 0.93, 0.91], gndCol: [0.68, 0.57, 0.49], mapAz: (180 + az * 180 / Math.PI + 360) % 360, mapPol: 34 };
  }

  function applyLighting(gl, p, mvp, dark) {
    const L = sunLighting(dark);
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(p.uMvp, false, mvp);
    gl.uniform3f(p.uSunDir, L.dir[0], L.dir[1], L.dir[2]);
    gl.uniform3f(p.uSunCol, L.sunCol[0], L.sunCol[1], L.sunCol[2]);
    gl.uniform3f(p.uSkyCol, L.skyCol[0], L.skyCol[1], L.skyCol[2]);
    gl.uniform3f(p.uGndCol, L.gndCol[0], L.gndCol[1], L.gndCol[2]);
  }
  function bindAttribs(gl, p, buf) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const stride = 36;
    gl.enableVertexAttribArray(p.aPos);
    gl.vertexAttribPointer(p.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(p.aNorm);
    gl.vertexAttribPointer(p.aNorm, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(p.aCol);
    gl.vertexAttribPointer(p.aCol, 3, gl.FLOAT, false, stride, 24);
  }

  let _mapRef = null;

  const SH_VS = `
    attribute vec3 a_pos;
    uniform mat4 u_mvp;
    uniform vec2 u_shear;
    void main() {
      vec3 sp = vec3(a_pos.x - a_pos.z * u_shear.x, a_pos.y - a_pos.z * u_shear.y, 0.25);
      gl_Position = u_mvp * vec4(sp, 1.0);
    }
  `;
  const SH_FS = `
    precision mediump float;
    uniform vec4 u_shadowCol;
    void main() { gl_FragColor = u_shadowCol; }
  `;
  function makeShadowProgram(gl) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, SH_VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, SH_FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return {
      prog: p,
      aPos: gl.getAttribLocation(p, 'a_pos'),
      uMvp: gl.getUniformLocation(p, 'u_mvp'),
      uShear: gl.getUniformLocation(p, 'u_shear'),
      uCol: gl.getUniformLocation(p, 'u_shadowCol')
    };
  }

  function createMonumentsLayer(dark,cutaway=()=>false) {
    let p, sh, buf, core, roofRanges, count = 0;
    function draw(gl,end) {
      let start=0;
      if(cutaway())for(const [first,last] of roofRanges) {
        if(first>=end)break;
        gl.drawArrays(gl.TRIANGLES,start,first-start);
        start=last;
      }
      if(start<end)gl.drawArrays(gl.TRIANGLES,start,end-start);
    }
    return {
      id: 'monuments-3d',
      type: 'custom',
      renderingMode: '3d',
      onAdd(map, gl) {
        _mapRef = map;
        p = makeProgram(gl);
        sh = makeShadowProgram(gl);
        const mesh = buildMonumentMesh(dark), verts=mesh.verts;
        core=mesh.core;
        roofRanges=mesh.roofRanges;
        count = verts.length / 9;
        buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
      },
      render(gl, arg) {
        if (!count || (_mapRef && _mapRef.getZoom() < 11.8)) return;
        const mvp = computeMVP(arg), isDark = prefersDark.matches, L = sunLighting(isDark);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.disable(gl.CULL_FACE);
        // Pass 1: Real sun-projected ground shadows on daylight piazzas (zero extra geometry)
        if (!L.night && sh) {
          const sz = Math.max(L.dir[2], 0.36);
          const sx = Math.max(-1.6, Math.min(1.6, L.dir[0] / sz));
          const sy = Math.max(-1.6, Math.min(1.6, L.dir[1] / sz));
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(true);
          gl.depthFunc(gl.LESS);
          gl.useProgram(sh.prog);
          gl.uniformMatrix4fv(sh.uMvp, false, mvp);
          gl.uniform2f(sh.uShear, sx, sy);
          gl.uniform4f(sh.uCol, 0.14, 0.19, 0.18, L.golden ? 0.18 : 0.22);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.enableVertexAttribArray(sh.aPos);
          gl.vertexAttribPointer(sh.aPos, 3, gl.FLOAT, false, 36, 0);
          draw(gl,core);
          gl.depthFunc(gl.LEQUAL);
          gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        }
        // Pass 2: Solid sunlit 3D Florentine monuments (with warm architectural uplighting at night)
        gl.depthMask(true);
        applyLighting(gl, p, mvp, isDark);
        if (L.night) {
          gl.uniform3f(p.uGndCol, 1.24, 1.02, .79);
          gl.uniform3f(p.uSkyCol, .74, .84, 1.0);
        } else {
          gl.uniform3f(p.uGndCol,.98,.86,.74);
        }
        bindAttribs(gl, p, buf);
        draw(gl,_mapRef.getZoom()<15.45 ? core : count);
      },
      onRemove(_map, gl) {
        if (buf) gl.deleteBuffer(buf);
        if (p?.prog) gl.deleteProgram(p.prog);
        if (sh?.prog) gl.deleteProgram(sh.prog);
      }
    };
  }

  function createFleetLayer(dark, getVehicles) {
    let p, buf;
    const mesh = new MeshBuilder(120000);
    const colCache = new Map();
    const rgb = c => { let v = colCache.get(c); if (!v) { v = hex(c); colCache.set(c, v); } return v; };
    const roofCol = hex('#eef2f4'), roofPick = hex('#ffffff'), winCol = hex(dark ? '#172326' : '#223136');
    const SIZE = { bus: [12, 2.55, 3.3, 1], tram: [32, 2.6, 3.4, 5], train: [90, 3.2, 4.0, 4] };

    const lamp=[2.1,2.05,1.82],tail=[2.3,.055,.02],amber=[1.6,.65,.08];
    function streetVehicle(item,len,w,h,n,night) {
      const bus=item.mode==='bus', tram=item.mode==='tram', train=item.mode==='train';
      const italo=item.v?.operator==='Italo', coach=item.v?.operator==='FlixBus';
      const express=train && (italo || ['FR','FA','AV','NTV'].includes(item.v?.line));
      const regional=train && !express;
      const black=rgb('#121c28'),metal=rgb('#85949f'),silver=rgb('#cbd4dc'),white=rgb('#f7faf9');
      const paint=coach?rgb('#93d527'):bus?white:tram?silver:italo?rgb('#aa1735'):express?rgb('#da2136'):rgb('#8596ab');
      const stripe=bus?rgb('#008f93'):tram?rgb('#ce2b48'):regional?rgb('#ffc629'):italo?rgb('#d2a563'):white;
      const glass=night?[1.08,.84,.56]:rgb('#344c63'), wind=rgb('#1b3042');
      const step=len/n;
      for (let i=0;i<n;i++) {
        const offset=-len/2+(i+.5)*step,cl=step-(bus?0:tram?.16:.36);
        const anchor=item.anchor?.(offset,step);
        mesh.frame(anchor?.lon??item.lon,anchor?.lat??item.lat,-(anchor?.bearing??item.bearing));
        const cy=anchor?0:offset,end=cl/2;
        const box=(x,y,z,width,length,top,col)=>mesh.box(x,cy+y,z*h,width,length,top*h,col);
        const nose=bus?0:tram?1.18:express?4.5:2.05;
        const front=i===n-1?nose:0, back=i===0?nose:0;
        const mid=(back-front)/2,body=cl-front-back;
        box(0,mid,.08,w*.83,body,.24,black);
        box(0,mid,.16,w,body,.91,paint);
        box(0,mid,.91,w*.92,body,.95,paint);
        box(0,mid,.95,w*.76,body*.98,.964,metal);
        box(0,mid+.13*body,.964,w*.65,body*.38,1,coach?paint:white);
        for (let j=-2;j<=2;j++) box(0,mid+body*(.13+j*.045),1,w*.45,.07,1.008,metal);
        if (i<n-1) box(0,end,.2,w*.86,tram?.23:.43,.88,black);
        const panels=bus?8:tram?4:10,pitch=body/panels;
        for (const side of [-1,1]) {
          const x=side*w/2;
          box(x,mid,regional?.32:.445,.027,body,regional?.88:.835,black);
          box(x,mid,bus?.174:tram?.836:.225,.04,body,bus?.19:tram?.907:.275,stripe);
          if (regional) box(x,mid,.285,.04,body,.32,rgb('#234697'));
          for (let j=0;j<panels;j++) {
            const y=mid-body/2+(j+.5)*pitch;
            const door=bus?side===1 && (j===7 || (!coach && (j===0 || j===4)))
              :tram?j===1:regional && (j===1 || j===8);
            if (door) {
              box(x+side*.024,y,.155,.055,pitch*.92,.85,regional?stripe:black);
              for (const a of [-1,1]) box(x+side*.055,y+a*pitch*.21,.26,.025,pitch*.35,.78,wind);
            } else if (regional) {
              for (const level of [.345,.651]) box(x+side*.022,y,level,.025,pitch*.83,level+.18,glass);
            } else box(x+side*.022,y,bus?.49:.51,.025,pitch*.89,.79,glass);
          }
          if (bus) {
            for(const axle of [-.29,.255]) for(const [radius,col,dx] of [[.51,black,.04],[.27,metal,.055],[.13,black,.065]]) {
              const pts=[];
              for(let j=0;j<14;j++) pts.push([x+side*dx,cy+axle*cl+radius*Math.cos(j*Math.PI/7),.52+radius*Math.sin(j*Math.PI/7)]);
              mesh.cap(pts,col);
            }
            box(x+side*.11,end-.26,.78,.3,.07,.81,black);
            box(x+side*.23,end-.26,.64,.105,.16,.8,black);
          }
        }
        for (const sign of [-1,1]) {
          if (sign>0?i!==n-1:i!==0) continue;
          if (bus) {
            box(0,sign*(end+.012),.40,w*.95,.05,.89,black);
            box(0,sign*(end+.044),.43,w*.89,.022,.77,wind);
            box(0,sign*(end+.025),.24,w*.99,.06,.302,black);
            for (const side of [-1,1]) for (const dx of [.33,.41])
              box(side*w*dx,sign*(end+.06),.25,.135,.035,.292,sign>0?lamp:tail);
            if(sign<0) for(let j=0;j<4;j++) box(0,-end-.05,.32+j*.02,w*.63,.035,.331+j*.02,metal);
          } else {
            // Chamfered cab sections taper towards both ends of the train.
            const shell=(z,reach,width)=>{
              const a=cy+sign*(end-nose),b=a+sign*reach*nose,r=width*w;
              const ring=[[-w*.5,a,z*h],[w*.5,a,z*h],[r,b-sign*.12,z*h],[r*.78,b,z*h],[-r*.78,b,z*h],[-r,b-sign*.12,z*h]];
              return sign>0?ring:ring.reverse();
            };
            const sections=[[.12,.84,.39],[.28,1,.46],[.45,express?.81:1,.455],[.82,express?.22:.65,.42],[.93,.16,.38]];
            for(let j=1;j<sections.length;j++) mesh.loft(shell(...sections[j-1]),shell(...sections[j]),j===2 && tram?stripe:paint,j===4);
            const visor=(z,t,width)=>[[-width*w,cy+sign*(end-nose+t*nose+.025),z*h],[width*w,cy+sign*(end-nose+t*nose+.025),z*h]];
            const [a,b]=visor(.45,express?.81:1,.37),[c,d]=visor(.82,express?.22:.65,.34);
            mesh.quad(a,b,d,c,wind);
            for (const side of [-1,1]) {
              box(side*.27*w,sign*(end-.02),.31,.24,.14,.378,black);
              box(side*.27*w,sign*(end+.05),.324,.16,.04,.364,sign>0?lamp:tail);
            }
            box(0,sign*(end-.04),.257,w*.69,.12,.288,stripe);
          }
          if (!express) {
            const y=sign*(end-(bus?-.065:nose*.32));
            box(0,y,.768,w*.67,.06,.86,black);
            for(let j=0;j<7;j++) box((j-3)*w*.077,y+sign*.04,.795,w*.052,.035,j%2?.817:.835,amber);
          }
        }
        if ((tram && i===2) || (train && i===1)) {
          for (const side of [-1,1]) {
            const x=side*.36;
            mesh.quad([x,cy-1,h],[x,cy+1,h+.49],[x,cy+1,h+.58],[x,cy-1,h+.09],black);
            mesh.quad([x,cy+1,h+.5],[x,cy-.4,h+1.05],[x,cy-.4,h+1.14],[x,cy+1,h+.59],black);
          }
          box(0,-.4,1+1.06/h,1.7,.09,1+1.15/h,metal);
        }
      }
    }
    return {
      id: 'fleet-3d',
      type: 'custom',
      renderingMode: '3d',
      onAdd(map, gl) {
        _mapRef = map;
        p = makeProgram(gl);
        buf = gl.createBuffer();
      },
      render(gl, arg) {
        const list = getVehicles();
        if (!list.length || !_mapRef) return;
        const zoom = _mapRef.getZoom();
        const detail = zoom >= 14.2;
        const night = sunLighting(false).night;
        const mpp = 78271.5 * Math.cos(43.77 * Math.PI / 180) / 2 ** zoom;
        mesh.reset();

        for (let idx = 0; idx < list.length; idx++) {
          const item = list[idx];
          const [L, W, H, n] = SIZE[item.mode] || SIZE.bus;
          const k = Math.max(1, mpp * (zoom < 13 ? 5 : 9) / W);
          const len = Math.max(L, W * k * (item.mode === 'bus' ? 2.2 : 3.6));
          const wid = W * k, hgt = H * k;
          mesh.frame(item.lon, item.lat, -item.bearing);
          const bodyC = rgb(item.color), topC = item.picked ? roofPick : roofCol;

          if (zoom>=17 && !item.economy) {
            streetVehicle(item,len,wid,hgt,n,night);
          } else if (!detail || item.economy) {
            mesh.box(0, 0, 0, wid, len, hgt * 0.82, bodyC, bodyC);
            mesh.box(0, 0, hgt * 0.82, wid * 0.86, len * 0.94, hgt, topC, topC);
          } else {
            const carLen = len / n, gap = n > 1 ? len * 0.022 : 0;
            for (let i = 0; i < n; i++) {
              const cy = -len / 2 + (i + 0.5) * carLen;
              const cl = carLen - (i < n - 1 ? gap : 0);
              mesh.box(0, cy, 0.25 * k, wid, cl, hgt * 0.52, bodyC, bodyC);
              mesh.box(0, cy, hgt * 0.52, wid * 0.96, cl * 0.96, hgt * 0.78, winCol, winCol);
              mesh.box(0, cy, hgt * 0.78, wid * 0.88, cl * 0.92, hgt, topC, topC);
            }
          }
        }

        const count = mesh.len / 9;
        if (!count) return;
        const mvp = computeMVP(arg);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.disable(gl.CULL_FACE);
        applyLighting(gl, p, mvp, prefersDark.matches);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.data.subarray(0, mesh.len), gl.STREAM_DRAW);
        bindAttribs(gl, p, buf);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      },
      onRemove(_map, gl) {
        if (buf) gl.deleteBuffer(buf);
        if (p?.prog) gl.deleteProgram(p.prog);
      }
    };
  }

  // The worker only receives new z14 tiles. Camera changes reuse its projected rings.
  function createDistrictLayer(reduced) {
    let program,buffer,worker,timer,count=0,pending,keys=new Set(),version=0,previous;
    let map,active=false,fade;
    function schedule() {
      clearTimeout(timer);
      timer=setTimeout(update,110);
    }
    function loaded(e) {
      if(e.sourceId==='omt' && e.isSourceLoaded && !map.isMoving())schedule();
    }
    function enabled() {
      return !reduced() && map.getZoom()>=14.4;
    }
    function update() {
      if(!worker || !enabled())return;
      // Select tiles around the current camera anywhere in the city. Avoid
      // decoding remote geometry visible only near the horizon at high pitch.
      const origin=getOrigin(),pos=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
      const reach=origin.s*16384*1300,cx=pos.x*16384,cy=pos.y*16384;
      const groups=new Map();
      for(const feature of map.querySourceFeatures('omt',{sourceLayer:'building'})) {
        const {z,x,y}=feature.tile||{};
        if(z!==14 || x>cx+reach || x+1<cx-reach || y>cy+reach || y+1<cy-reach)continue;
        const key=x+'/'+y;
        if(!groups.has(key))groups.set(key,[]);
        if(!keys.has(key))groups.get(key).push({id:feature.id,geometry:feature.geometry,properties:feature.properties});
      }
      if(!groups.size)return;
      const added=[...groups].filter(([key])=>!keys.has(key));
      const view={center:[(pos.x-origin.ox)/origin.s,(origin.oy-pos.y)/origin.s],
        zoom:map.getZoom(),night:!!sunLighting(prefersDark.matches).night};
      if(!added.length && groups.size===keys.size && previous && previous.night===view.night &&
        [15.5,16.4,16.75,18].every(t=>(previous.zoom>=t)===(view.zoom>=t)) && Math.abs(view.zoom-previous.zoom)<.35 &&
        Math.hypot(previous.center[0]-view.center[0],previous.center[1]-view.center[1])<48)return;
      previous=view;
      keys=new Set(groups.keys());
      worker.postMessage({origin,view,keys:[...keys],added,version:++version});
    }
    return {
      id:'district-3d',type:'custom',renderingMode:'3d',
      onAdd(instance,gl) {
        map=instance;
        program=makeProgram(gl,true);
        buffer=gl.createBuffer();
        worker=new Worker(new URL('district-worker.js',document.baseURI),{type:'module'});
        worker.onmessage=({data})=>{
          if(data.version!==version)return;
          pending=data.vertices;
          fade=[...data.center,data.stats.radius];
          this.stats={...data.stats,sources:data.sources,triangles:pending.length/27};
          map.triggerRepaint();
        };
        worker.onerror=e=>console.warn('District mesh unavailable',e.message);
        map.on('moveend',schedule);
        map.on('sourcedata',loaded);
        prefersDark.addEventListener('change',schedule);
        schedule();
      },
      render(gl,arg) {
        if(reduced() || map.getZoom()<14.4) {active=false;return;}
        if(!active){active=true;schedule();}
        if(pending) {
          gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
          gl.bufferData(gl.ARRAY_BUFFER,pending,gl.STATIC_DRAW);
          count=pending.length/9;
          pending=null;
        }
        if(!count)return;
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.disable(gl.CULL_FACE);
        const dark=prefersDark.matches,night=!!sunLighting(dark).night;
        if(previous && night!==previous.night) {previous=null;schedule();}
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        applyLighting(gl,program,computeMVP(arg),dark);
        gl.uniform4f(program.uDistrict,...fade,Math.min(1,(map.getZoom()-14.4)/1.65));
        if(night) {
          gl.uniform3f(program.uGndCol,.57,.51,.51);
          gl.uniform3f(program.uSkyCol,.46,.55,.71);
          gl.uniform3f(program.uSunCol,.42,.47,.63);
        } else gl.uniform3f(program.uGndCol,.94,.83,.72);
        bindAttribs(gl,program,buffer);
        gl.drawArrays(gl.TRIANGLES,0,count);
      },
      onRemove(instance,gl) {
        clearTimeout(timer);
        instance.off('moveend',schedule);
        instance.off('sourcedata',loaded);
        prefersDark.removeEventListener('change',schedule);
        worker?.terminate();
        worker=null;
        if(buffer)gl.deleteBuffer(buffer);
        if(program?.prog)gl.deleteProgram(program.prog);
      }
    };
  }

  return { createMonumentsLayer, createDistrictLayer, createFleetLayer, sunLighting };
})();
