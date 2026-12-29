// The face of Rightu and of each agent: a clay speech bubble that blinks, listens, thinks and talks.
// Every avatar is ray-marched by one shared WebGL2 canvas and copied into its own 2D canvas.
// Without WebGL2 a flat SVG with the same face stands in.

import type { Origin } from "../core/types.ts";

export type Who = Origin | "rightu";
export type Mood = "ready" | "listening" | "thinking" | "speaking" | "working" | "needs" | "failed" | "asleep";

type Rgb = [number, number, number];

/** The light and dark end of the clay, and the colour of the sound arcs. */
const COLOURS: Record<Who, { hi: Rgb; lo: Rgb; wave: Rgb }> = {
  rightu: { hi: [1, 0.73, 0.57], lo: [0.95, 0.36, 0.29], wave: [0.95, 0.4, 0.3] },
  t3: { hi: [1, 0.62, 0.8], lo: [0.8, 0.2, 0.52], wave: [0.85, 0.24, 0.57] },
  claude: { hi: [1, 0.73, 0.57], lo: [0.95, 0.36, 0.29], wave: [0.95, 0.4, 0.3] },
  gemini: { hi: [0.62, 0.74, 1], lo: [0.36, 0.34, 0.92], wave: [0.42, 0.44, 0.95] },
  opencode: { hi: [0.95, 0.94, 0.92], lo: [0.55, 0.54, 0.56], wave: [0.52, 0.5, 0.52] },
};

/** The canvas is this much wider than the element, so the shadow and a hop are not cut off. */
const BLEED = 1.6;
/** The body is 2 units wide in the shader, and takes 90% of the element. */
const SCALE = 0.9 / BLEED;
/** Half the angle of a sound wave, in radians. */
const HALF = 0.5;
/** Where the thinking dots are, and how wide. */
const DOTS = [[4, 12, 3.6], [-2, 5, 4.6], [-9.5, -3, 5.8]] as const;
/** A ring with a gap. The style sheet turns it round its middle, at 1 7. */
const RING = "M1 1.5A5.5 5.5 0 1 1 -4.5 7";
const NS = "http://www.w3.org/2000/svg";

const VERTEX = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0,1);}`;

const FRAGMENT = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 R,G,Off,E;
uniform vec3 Hi,Lo;
uniform float Roll,Sq,B,Cl,Wk,Wd,Sd,Br,Mo,Sm,S;
uniform int Aa;
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float cp(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 d=b-a;float h=clamp(dot(p-a,d)/dot(d,d),0.,1.);return length(p-a-d*h)-mix(r1,r2,h);}
float map(vec3 p){
 vec3 q=abs(p-vec3(0,.10,0))/vec3(1.0,.80,.70);
 float d=(pow(pow(q.x,2.9)+pow(q.y,2.9)+pow(q.z,2.3),1./2.75)-1.)*.62;
 return sm(d,cp(p,vec3(.34,-.52,.0),vec3(.62,-1.02,.06),.27,.07),.22);}
vec3 nor(vec3 p){vec2 e=vec2(1,-1)*.0012;return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
mat3 rot(vec2 g){float y=-g.x,x=g.y;float cy=cos(y),sy=sin(y),cx=cos(x),sx=sin(x);return mat3(cy,0,sy, 0,1,0, -sy,0,cy)*mat3(1,0,0, 0,cx,-sx, 0,sx,cx);}
// Paint a shape given by its distance d, with a soft edge one pixel wide.
float ink(float d,float w){return 1.-smoothstep(-w,w,d);}
vec3 face(vec3 a,vec2 q,float w){
 vec3 dark=vec3(.12,.085,.14);
 vec2 c=vec2(abs(q.x-E.x*.6)-.58,q.y-.02-E.y*.5)/vec2(.15,.10);
 a=mix(a,vec3(1.,.40,.38),exp(-dot(c,c))*.45);
 vec2 f=q-E;
 float side=sign(f.x);
 vec2 e=vec2(abs(f.x)-.34,f.y-.20);
 // listening, it shuts the eye away from the sound
 float shut=max(Cl,side<0.?Wk:0.);
 float open=max(B*(1.-shut*1.7),.08);
 if(shut>.5||(Sd>.3&&open<.6)){
  // shut: a soft curve
  vec2 s=e-vec2(0,.05);
  a=mix(a,dark,ink(max(abs(length(s)-.100)-.022,s.y+.045),w));
 }else{
  vec2 es=vec2(e.x,e.y/open);
  // the side-eye: the white comes in and the pupil slides to the side, with white left all the way round
  vec2 pc=vec2(.038*Sd,.004*Sd);
  if(Sd>.01){
   float wr=.098+.050*Sd;
   float d=(length(es/vec2(1.,.93))-wr*Wd);
   d=max(d,es.y-mix(.2,.130,Sd)*Wd);
   a=mix(a,dark,ink(d-.020*Sd,w)*min(1.,Sd*2.));
   a=mix(a,vec3(1.,.99,.97),ink(d,w)*min(1.,Sd*1.6));
   float pu=max(length(vec2(f.x-side*.34,es.y)-pc)-mix(.098,.076,Sd)*Wd,d);
   a=mix(a,dark,ink(pu,w));
  }else a=mix(a,dark,ink((length(es)-.098*Wd)*min(1.,open*1.5),w));
  vec2 gl=vec2(f.x-side*.34,f.y-.20)-pc*vec2(1,1);
  a=mix(a,vec3(1.),ink(length((gl-vec2(-.030,.036*open))*vec2(1.,1./max(open,.4)))-.030*Wd,w)*smoothstep(.45,.8,open));
 }
 if(Br>.01){
  vec2 s=vec2(e.x+.01,e.y-.04);
  float d=max(abs(length(s)-.225)-.014,.183-s.y);
  a=mix(a,dark,ink(d,w)*Br*.85);
 }
 vec2 m=f-vec2(0,.06);
 if(Mo>.04){
  // talking: an open round mouth with a little tongue
  vec2 h=vec2(.085+.040*Mo,.030+.095*Mo);
  vec2 mm=m-vec2(0,-.095-h.y*.25);
  float d=(length(mm/h)-1.)*min(h.x,h.y);
  d=max(d,mm.y-h.y*(.45+.25*Mo))-.008;
  vec3 in_=mix(dark,vec3(.93,.34,.40),ink(length((mm-vec2(0,-h.y*.95))/vec2(1.,.8))-h.x*.72,w));
  a=mix(a,in_,ink(d,w));
 }else if(Sm>.5){
  a=mix(a,dark,ink((length((m-vec2(-.035,-.11))/vec2(1.,.85))-.048),w));
 }else{
  // a smile, or upside down when something went wrong
  vec2 mf=Sm<-.5?vec2(m.x,-m.y-.21):m;
  a=mix(a,dark,ink(max(abs(length(mf)-.135)-.026,mf.y+(Sm<-.5?.075:.045)),w));
 }
 return a;}
vec4 shade(vec2 fc,mat3 M,mat3 Mi){
 vec2 p=(fc*2.-R)/R.y/S+vec2(0,-.06);
 // lean, squash and hop move the whole body on screen
 vec2 bp=(p-Off-vec2(0,-.75))/vec2(1.+Sq,1.-Sq)+vec2(0,-.75);
 vec3 ro=Mi*vec3(bp,4.),rd=Mi*vec3(0,0,-1);
 vec3 inv=1./rd,n0=-inv*ro,k=abs(inv)*vec3(1.08,1.17,.80),c=vec3(0,-.10,0);n0+=inv*c;
 vec3 t1=n0-k,t2=n0+k;float tn=max(max(t1.x,t1.y),t1.z),tf=min(min(t2.x,t2.y),t2.z);
 if(tn>tf)return vec4(0);
 float t=tn;bool hit=false;
 for(int i=0;i<72;i++){float h=map(ro+rd*t);if(h<.0012){hit=true;break;}t+=h;if(t>tf)break;}
 if(!hit)return vec4(0);
 vec3 q=ro+rd*t,n=nor(q),wn=M*n;float w=2.6/R.y/S;
 float ao=1.;for(int i=1;i<4;i++){float d=float(i)*.09;ao-=max(0.,d-map(q+n*d))*(1.1/float(i));}
 vec3 L=normalize(vec3(-.42,.72,.60));
 float kk=dot(wn,L)*.5+.5;
 vec3 a=mix(Lo,Hi,smoothstep(.12,.94,kk));
 if(q.z>0.)a=face(a,q.xy,w);
 a*=mix(.62,1.,clamp(ao,0.,1.));
 float fr=pow(1.-max(0.,wn.z),2.6);a+=vec3(.16,.17,.26)*fr*smoothstep(-.7,.7,wn.x*.6-wn.y*.2+.2);
 vec3 hv=normalize(L+vec3(0,0,1));a+=vec3(1.,.97,.92)*(pow(max(0.,dot(wn,hv)),26.)*.25);
 return vec4(clamp(a,0.,1.),1.);}
void main(){
 float c=cos(Roll),sn=sin(Roll);
 mat3 M=mat3(c,sn,0, -sn,c,0, 0,0,1)*rot(G),Mi=transpose(M);
 vec4 s=vec4(0);
 for(int i=0;i<Aa;i++){
  vec2 j=Aa==2?vec2(i==0?-.25:.25):vec2(float(i%2)*.5-.25,float(i/2)*.5-.25);
  s+=shade(gl_FragCoord.xy+j,M,Mi);}
 s/=float(Aa);
 vec2 p=(gl_FragCoord.xy*2.-R)/R.y/S+vec2(0,-.06);
 vec2 qd=p-vec2(Off.x,-.42);
 float sd=(1.-smoothstep(.50,1.36,length(qd)))*.34*(1.-max(0.,Off.y)*1.6);
 o=vec4(s.rgb+vec3(.28,.16,.30)*sd*(1.-s.a),s.a+sd*(1.-s.a));}`;

/** Everything the shader is told about one frame. */
interface Pose {
  gaze: [number, number];
  face: [number, number];
  off: [number, number];
  roll: number;
  squash: number;
  blink: number;
  closed: number;
  /** Only the eye away from the sound. */
  wink: number;
  wide: number;
  side: number;
  brow: number;
  mouth: number;
  /** 1 is a small round mouth, and -1 a sad one. */
  small: number;
  hi: Rgb;
  lo: Rgb;
}

const UNIFORMS = ["R", "G", "Off", "E", "Hi", "Lo", "Roll", "Sq", "B", "Cl", "Wk", "Wd", "Sd", "Br", "Mo", "Sm", "S", "Aa"] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

interface Painter {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  uniforms: Uniforms;
  lost: boolean;
}

/** undefined until the first avatar, null when WebGL2 cannot be used. */
let painter: Painter | null | undefined;
const avatars = new Set<Avatar>();
let timer: ReturnType<typeof setTimeout> | undefined;
let still: MediaQueryList;

function setup(gl: WebGL2RenderingContext): Uniforms {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  return Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, n)])) as Uniforms;
}

function createPainter(): Painter | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  try {
    const made: Painter = { canvas, gl, uniforms: setup(gl), lost: false };
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      made.lost = true;
      // If it does not come back soon, show the flat faces.
      giveUp = setTimeout(() => avatars.forEach((x) => x.flat(true)), 3000);
    });
    canvas.addEventListener("webglcontextrestored", () => {
      clearTimeout(giveUp);
      made.uniforms = setup(gl);
      made.lost = false;
      avatars.forEach((x) => x.flat(false));
      wake();
    });
    return made;
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** One timer for all avatars. It sleeps until the next one is due, and stops while the page is hidden. */
function tick(): void {
  timer = undefined;
  if (document.hidden) return;
  const now = performance.now();
  let next = Infinity;
  for (const avatar of avatars) next = Math.min(next, avatar.frame(now));
  if (next < Infinity) timer = setTimeout(tick, Math.max(4, next - performance.now()));
}

function wake(): void {
  clearTimeout(timer);
  timer = setTimeout(tick, 0);
}

function start(): void {
  if (painter !== undefined) return;
  painter = createPainter();
  still = matchMedia("(prefers-reduced-motion: reduce)");
  still.addEventListener("change", () => {
    avatars.forEach((x) => x.touch());
    wake();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) wake();
  });
}

const rgb = (c: Rgb) => `rgb(${c.map((v) => Math.round(v * 255)).join(" ")})`;
const mixed = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function place(element: HTMLElement | SVGElement, size: number, offset: number): void {
  Object.assign(element.style, { position: "absolute", left: `${offset}px`, top: `${offset}px`, width: `${size}px`, height: `${size}px`, overflow: "visible" });
}

/** A value that runs to its target with a little overshoot. */
class Spring {
  value: number;
  #speed = 0;
  constructor(value = 0) {
    this.value = value;
  }
  step(target: number, dt: number): number {
    // Small steps, so it stays calm at low frame rates.
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.#speed += ((target - this.value) * 110 - this.#speed * 15) * h;
      this.value += this.#speed * h;
    }
    return this.value;
  }
  snap(target: number): number {
    this.#speed = 0;
    return (this.value = target);
  }
  get moving(): boolean {
    return Math.abs(this.#speed) > 0.02;
  }
}

export class Avatar {
  readonly element: HTMLElement;
  #size: number;
  #canvas: HTMLCanvasElement;
  #arcs: SVGPathElement[] = [];
  #flat: { root: SVGSVGElement; body: SVGPathElement; face: SVGGElement; open: SVGGElement; shut: SVGPathElement; smile: SVGPathElement; mouth: SVGEllipseElement } | null = null;

  #who: Who = "rightu";
  #mood: Mood = "ready";
  #set = false;
  level = 0;
  #loud = 0;
  #look: [number, number] = [0, 0];

  #hi: Rgb = [...COLOURS.rightu.hi];
  #lo: Rgb = [...COLOURS.rightu.lo];
  #wave: Rgb = [...COLOURS.rightu.wave];

  #yaw = new Spring(-0.16);
  #pitch = new Spring(-0.12);
  #roll = new Spring();
  #leanX = new Spring();
  #faceX = new Spring();
  #faceY = new Spring();
  #side = 0;
  #wink = 0;
  #brow = 0;
  #wide = 1;
  #closed = 0;

  #last = 0;
  #due = 0;
  #time = Math.random() * 10;
  #since = 0;
  #phase = 0;
  /** How much of the waves, the dots and the ring is seen. */
  #shown = { listening: 0, thinking: 0, working: 0 };
  #blinkAt = 1.5 + Math.random() * 3;
  #glanceAt = 2 + Math.random() * 3;
  #glance: [number, number] = [0, 0];
  #drawn = "";

  constructor(size: number) {
    start();
    this.#size = size;
    this.element = document.createElement("div");
    this.element.className = "avatar";
    Object.assign(this.element.style, { position: "relative", width: `${size}px`, height: `${size}px`, overflow: "visible", flex: "none" });
    this.#canvas = document.createElement("canvas");
    const wide = size * BLEED;
    place(this.#canvas, wide, (size - wide) / 2);
    this.#canvas.style.pointerEvents = "none";
    this.element.append(this.#canvas);

    const over = svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
    place(over, size, 0);
    over.style.pointerEvents = "none";
    for (let i = 0; i < 3; i++) {
      const arc = svg("path", { fill: "none", "stroke-linecap": "round", opacity: 0 });
      this.#arcs.push(arc);
      over.append(arc);
    }
    this.element.append(over);

    if (!painter || painter.lost) this.flat(true);
    avatars.add(this);
    wake();
  }

  set(who: Who, mood: Mood): void {
    if (who === this.#who && mood === this.#mood && this.#set) return;
    if (mood !== this.#mood) this.#since = 0;
    this.#who = who;
    this.#mood = mood;
    // The first time there is nothing to cross over from.
    if (!this.#set && !this.#last) {
      this.#hi = [...COLOURS[who].hi];
      this.#lo = [...COLOURS[who].lo];
      this.#wave = [...COLOURS[who].wave];
    }
    this.#set = true;
    this.touch();
    wake();
  }

  look(x: number, y: number): void {
    this.#look = [clamp(x, -1, 1), clamp(y, -1, 1)];
  }

  remove(): void {
    avatars.delete(this);
    this.element.remove();
    this.#canvas.width = this.#canvas.height = 0;
  }

  /** Draw at the next tick, whatever the frame rate. */
  touch(): void {
    this.#due = 0;
    this.#drawn = "";
  }

  /** Shows the flat SVG face in place of the clay one, or takes it away again. */
  flat(on: boolean): void {
    this.#canvas.style.display = on ? "none" : "";
    if (!on) {
      this.#flat?.root.remove();
      this.#flat = null;
    } else if (!this.#flat) {
      const root = svg("svg", { viewBox: "-2 -2 80 80", "aria-hidden": "true" });
      place(root, this.#size, 0);
      const body = svg("path", { d: "M26 7h24c14 0 23 9 23 23v8c0 14-9 23-23 23H37L20 73c-1.500 1-3.300 0-3-2l1.200-11.500C8.500 57 3 49.500 3 38v-8C3 16 12 7 26 7z", transform: "matrix(-1 0 0 1 76 0)" });
      const face = svg("g");
      const open = svg("g", { fill: "#2a1626" });
      open.append(svg("circle", { cx: 26, cy: 31, r: 4.8 }), svg("circle", { cx: 50, cy: 31, r: 4.8 }));
      const line = { fill: "none", stroke: "#2a1626", "stroke-width": 3.4, "stroke-linecap": "round" };
      const shut = svg("path", { d: "M21 30c2 4 8 4 10 0M45 30c2 4 8 4 10 0", ...line });
      const smile = svg("path", { d: "M33 40c2 4.500 8 4.500 10 0", ...line });
      const mouth = svg("ellipse", { cx: 38, cy: 43, rx: 5, ry: 3, fill: "#2a1626" });
      face.append(open, shut, smile, mouth);
      root.append(body, face);
      this.element.prepend(root);
      this.#flat = { root, body, face, open, shut, smile, mouth };
    }
    this.touch();
    wake();
  }

  /** Draws if it is time, and says when the next frame is due. */
  frame(now: number): number {
    if (now + 3 < this.#due) return this.#due;
    const calm = still.matches;
    // A long pause (hidden page) must not throw the springs about.
    const dt = this.#last ? Math.min(0.1, (now - this.#last) / 1000) : 1 / 30;
    this.#last = now;
    if (!calm) {
      this.#time += dt;
      this.#since += dt;
    }
    const pose = this.#pose(dt, calm);
    const busy = this.#draw(pose);
    this.#arcsAt(calm, dt);
    if (calm) return (this.#due = Infinity);
    const mood = this.#mood;
    const fast = busy || mood === "listening" || mood === "speaking" || mood === "needs" || mood === "thinking" || this.#yaw.moving || this.#pitch.moving || pose.blink < 1;
    return (this.#due = now + (fast ? 33 : mood === "asleep" ? 100 : 70));
  }

  #pose(dt: number, calm: boolean): Pose {
    const mood = this.#mood;
    const t = this.#time;
    const ease = (from: number, to: number, rate: number) => (calm ? to : from + (to - from) * (1 - Math.exp(-dt * rate)));

    const level = clamp(this.level);
    this.#loud = ease(this.#loud, level, level > this.#loud ? 22 : 9);
    const loud = this.#loud;

    const colour = COLOURS[this.#who];
    this.#hi = mixed(this.#hi, colour.hi, ease(0, 1, 11));
    this.#lo = mixed(this.#lo, colour.lo, ease(0, 1, 11));
    this.#wave = mixed(this.#wave, colour.wave, ease(0, 1, 11));

    let yaw = -0.16, pitch = -0.12, roll = 0, leanX = 0, fx = 0, fy = 0;
    let side = 0, brow = 0, wide = 1, closed = 0, mouth = 0, small = 0, squash = 0, hop = 0, blink = 1;

    if (!calm && mood !== "asleep") {
      if (t > this.#blinkAt + 0.14) this.#blinkAt = t + 2.2 + Math.random() * 3.6;
      else if (t > this.#blinkAt) blink = 0.08;
    }
    const breath = calm ? 0 : Math.sin(t * (mood === "asleep" ? 1.4 : 2.1));

    if (mood === "ready") {
      squash = breath * 0.014;
      if (!calm && t > this.#glanceAt) {
        const back = this.#glance[0] !== 0;
        this.#glance = back ? [0, 0] : [(Math.random() < 0.6 ? -1 : 1) * 0.2, (Math.random() - 0.4) * 0.14];
        this.#glanceAt = t + (back ? 3 + Math.random() * 4 : 0.9 + Math.random() * 0.6);
      }
      yaw += this.#glance[0];
      pitch += this.#glance[1];
      fx = this.#glance[0] * 0.18;
      fy = this.#glance[1] * 0.15;
    } else if (mood === "listening") {
      // To its right on screen, where the user's own words appear.
      yaw = 0.42 + loud * 0.05;
      pitch = -0.06;
      roll = -0.11;
      leanX = 0.05 + loud * 0.02;
      fx = 0.03;
      fy = 0.02;
      side = 1;
      brow = 1;
      wide = 1.04 + loud * 0.08;
      squash = breath * 0.006;
    } else if (mood === "thinking") {
      const sway = calm ? 0 : Math.sin(t * 1.25);
      // The other way than when it listens, so the two are easy to tell apart.
      yaw = -0.3 + sway * 0.09;
      pitch = 0.27;
      roll = 0.06 + sway * 0.045;
      leanX = sway * 0.025;
      fx = -0.09;
      fy = 0.09;
      small = 1;
      squash = breath * 0.01;
    } else if (mood === "speaking") {
      mouth = calm ? 0.45 : smooth(0.03, 0.85, loud);
      yaw = -0.1 + (calm ? 0 : Math.sin(t * 1.7) * 0.07);
      pitch = -0.08 + mouth * 0.07;
      roll = calm ? 0 : Math.sin(t * 2.3) * 0.02;
      const bounce = calm ? 0 : Math.abs(Math.sin(t * 4.5)) * loud;
      hop = bounce * 0.022;
      squash = loud * 0.012 - bounce * 0.014;
    } else if (mood === "working") {
      // It reads: along the line, and quickly back to the next one.
      const u = calm ? 0.5 : (t % 2.6) / 2.6;
      const along = u < 0.8 ? smooth(0, 0.8, u) : 1 - smooth(0.8, 1, u);
      yaw = -0.2 + along * 0.32;
      // Not down: in the stack only the top of its face is seen.
      pitch = 0.08;
      fx = -0.035 + along * 0.07;
      fy = 0.03;
      squash = breath * 0.01;
    } else if (mood === "failed") {
      yaw = -0.12;
      pitch = -0.2;
      roll = -0.07;
      fy = -0.03;
      small = -1;
      squash = 0.015 + breath * 0.008;
    } else if (mood === "needs") {
      yaw = -0.04;
      pitch = -0.04;
      wide = 1.18;
      squash = breath * 0.012;
      // Two small hops when it starts to need somebody, and again now and then: crouch, jump, land.
      const beat = calm ? 9 : this.#since % 7;
      const u = beat < 1.3 ? beat % 0.65 : 9;
      if (u < 0.12) squash += Math.sin((u / 0.12) * Math.PI) * 0.035;
      else if (u < 0.48) {
        const k = Math.sin(((u - 0.12) / 0.36) * Math.PI);
        hop = k * 0.085;
        squash -= k * 0.02;
      } else if (u < 0.65) squash += Math.sin(((u - 0.48) / 0.17) * Math.PI) * 0.03;
    } else {
      yaw = -0.14;
      pitch = -0.24;
      roll = 0.05;
      closed = 1;
      squash = breath * 0.022;
    }

    yaw += this.#look[0] * 0.14;
    pitch += this.#look[1] * 0.11;
    fx += this.#look[0] * 0.035;
    fy += this.#look[1] * 0.025;

    this.#side = ease(this.#side, side, 13);
    this.#brow = ease(this.#brow, brow, 10);
    this.#wide = ease(this.#wide, wide, 12);
    this.#closed = ease(this.#closed, closed, 11);
    this.#wink = ease(this.#wink, mood === "listening" ? 1 : 0, 11);
    const run = (s: Spring, to: number) => (calm ? s.snap(to) : s.step(to, dt));

    return {
      gaze: [run(this.#yaw, yaw), run(this.#pitch, pitch)],
      face: [run(this.#faceX, fx), run(this.#faceY, fy)],
      off: [run(this.#leanX, leanX), hop],
      roll: run(this.#roll, roll),
      squash,
      blink,
      closed: this.#closed,
      wink: this.#wink < 0.005 ? 0 : this.#wink,
      wide: this.#wide,
      side: this.#side < 0.005 ? 0 : this.#side,
      brow: this.#brow < 0.005 ? 0 : this.#brow,
      mouth,
      small,
      hi: this.#hi,
      lo: this.#lo,
    };
  }

  /** Returns true while something is still changing fast. */
  #draw(pose: Pose): boolean {
    const key = JSON.stringify(pose, (_, v: unknown) => (typeof v === "number" ? Math.round(v * 500) : v));
    if (key === this.#drawn) return false;
    if (this.#flat) {
      this.#drawn = key;
      this.#drawFlat(pose);
      return false;
    }
    if (!painter || painter.lost) return false;
    this.#drawn = key;
    const { canvas, gl, uniforms: u } = painter;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const px = Math.round(this.#size * BLEED * dpr);
    // A new canvas is 300 wide but only 150 high.
    if (canvas.height < px) canvas.width = canvas.height = px;
    if (this.#canvas.width !== px) this.#canvas.width = this.#canvas.height = px;
    gl.viewport(0, 0, px, px);
    gl.uniform2f(u.R, px, px);
    gl.uniform1f(u.S, SCALE);
    gl.uniform1i(u.Aa, dpr >= 1.5 ? 2 : 4);
    gl.uniform2f(u.G, ...pose.gaze);
    gl.uniform2f(u.E, ...pose.face);
    gl.uniform2f(u.Off, ...pose.off);
    gl.uniform3f(u.Hi, ...pose.hi);
    gl.uniform3f(u.Lo, ...pose.lo);
    gl.uniform1f(u.Roll, pose.roll);
    gl.uniform1f(u.Sq, pose.squash);
    gl.uniform1f(u.B, pose.blink);
    gl.uniform1f(u.Cl, pose.closed);
    gl.uniform1f(u.Wk, pose.wink);
    gl.uniform1f(u.Wd, pose.wide);
    gl.uniform1f(u.Sd, pose.side);
    gl.uniform1f(u.Br, pose.brow);
    gl.uniform1f(u.Mo, pose.mouth);
    gl.uniform1f(u.Sm, pose.small);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const context = this.#canvas.getContext("2d")!;
    context.clearRect(0, 0, px, px);
    // WebGL counts from the bottom, so the picture sits at the bottom of the shared canvas.
    context.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, px, px);
    return false;
  }

  #drawFlat(pose: Pose): void {
    const f = this.#flat!;
    f.body.setAttribute("fill", rgb(mixed(pose.lo, pose.hi, 0.55)));
    f.face.setAttribute("transform", `translate(${(pose.face[0] * 90).toFixed(1)} ${(-pose.face[1] * 60).toFixed(1)})`);
    const shut = pose.closed > 0.5 || pose.blink < 1;
    f.open.setAttribute("display", shut ? "none" : "inline");
    f.shut.setAttribute("display", shut ? "inline" : "none");
    const talking = pose.mouth > 0.04 || pose.small > 0.5;
    f.smile.setAttribute("transform", pose.small < -0.5 ? "matrix(1 0 0 -1 0 85)" : "");
    f.smile.setAttribute("display", talking ? "none" : "inline");
    f.mouth.setAttribute("display", talking ? "inline" : "none");
    f.mouth.setAttribute("ry", (2.4 + pose.mouth * 5).toFixed(1));
    f.root.style.transform = `translate(${(pose.off[0] * 45).toFixed(1)}%, ${(-pose.off[1] * 45).toFixed(1)}%) rotate(${(-pose.roll).toFixed(3)}rad)`;
  }

  /** Beside the face: sound on its way into the ear, three dots while it thinks, or a ring while it works. Units are percent of the element. */
  #arcsAt(calm: boolean, dt: number): void {
    const loud = this.#loud;
    this.#phase = calm ? 0.5 : (this.#phase + dt * 0.27) % 1;
    const signs = ["listening", "thinking", "working"] as const;
    for (const one of signs) this.#shown[one] += (Number(this.#mood === one) - this.#shown[one]) * (calm ? 1 : 1 - Math.exp(-dt * 8));
    // One goes before the next comes, so the same three lines can draw them all.
    const sign = signs.reduce((a, b) => (this.#shown[b] > this.#shown[a] ? b : a));
    const shown = this.#shown[sign];
    const colour = rgb(this.#wave);
    this.#arcs.forEach((arc, i) => {
      if (shown < 0.02) return arc.setAttribute("opacity", "0");
      arc.setAttribute("stroke", colour);
      arc.classList.toggle("ring", sign === "working" && i === 0);
      if (sign === "working") {
        arc.setAttribute("opacity", i ? "0" : (shown * 0.75).toFixed(2));
        arc.setAttribute("d", RING);
        return arc.setAttribute("stroke-width", "2.6");
      }
      if (sign === "thinking") {
        // They light up one after another, away from the head.
        const lit = calm ? 1 : 0.5 + 0.5 * Math.cos((this.#since * 1.1 - i * 0.18) * 2 * Math.PI);
        const [x, y, wide] = DOTS[i]!;
        arc.setAttribute("opacity", (shown * (0.3 + lit * 0.6)).toFixed(2));
        arc.setAttribute("d", `M${x} ${y}h.01`);
        arc.setAttribute("stroke-width", String(wide));
        return;
      }
      // Thin rings round the ear that close in on it, and fade at both ends. A louder voice only makes them clearer.
      const u = calm ? (i + 0.5) / 3 : (this.#phase + i / 3) % 1;
      const r = 42 - u * 17;
      const x = (82 + Math.cos(HALF) * r).toFixed(1);
      const dy = Math.sin(HALF) * r;
      arc.setAttribute("opacity", (shown * Math.sin(u * Math.PI) ** 1.5 * (0.45 + loud * 0.45)).toFixed(2));
      arc.setAttribute("d", `M${x} ${(48 - dy).toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x} ${(48 + dy).toFixed(1)}`);
      arc.setAttribute("stroke-width", (2.1 + loud * 0.7).toFixed(1));
    });
  }
}
