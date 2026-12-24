// Modelo 3D de Pascalia (three.js) con sus poses: window.POSE = normal | saluda | piensa | celebra | nose.
// Se dibuja en un navegador con WebGL; el resultado son los public/brand/pascalia*.webp. No hace parte de la aplicación.
import * as T from "three"; import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js";
const POSE=window.POSE||"normal", S=1200, r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true}); r.setSize(S,S); r.setClearColor(0,0);
r.toneMapping=T.NeutralToneMapping; r.toneMappingExposure=1.0; r.shadowMap.enabled=true; r.shadowMap.type=T.PCFSoftShadowMap; document.body.append(r.domElement);
const e=new T.Scene(); const pm=new T.PMREMGenerator(r); e.environment=pm.fromScene(new RoomEnvironment(),.04).texture; e.environmentIntensity=.62;
const cam=new T.PerspectiveCamera(24,1,1,3000); cam.position.set(0,-40,540); cam.lookAt(0,0,0);
const k=new T.DirectionalLight(0xfffaf0,2.7); k.position.set(-190,270,260); k.castShadow=true; k.shadow.mapSize.set(2048,2048); Object.assign(k.shadow.camera,{left:-150,right:150,top:150,bottom:-150,near:50,far:800}); k.shadow.radius=6; k.shadow.blurSamples=20; k.shadow.bias=-.0006; k.shadow.normalBias=1; e.add(k);
const f=new T.DirectionalLight(0xfff0c8,.5); f.position.set(220,-80,200); e.add(f);
const m=(c,o={})=>new T.MeshPhysicalMaterial({color:c,roughness:.38,clearcoat:.55,clearcoatRoughness:.28,...o});
const g=new T.Group(); e.add(g);
const poner=(geo,mat,p,s=[1,1,1],padre=g)=>{const x=new T.Mesh(geo,mat);x.position.set(...p);x.scale.set(...s);x.castShadow=x.receiveShadow=true;padre.add(x);return x};
// Pétalo: el mismo contorno del logo (dos curvas de Bézier), inflado.
const bz=(t,a,b,c,d)=>{const u=1-t;return u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d};
const ALTO=15, zP=(t,v)=>ALTO*Math.pow(Math.sin(Math.PI*Math.min(.999,t*.93+.035)),.6)*Math.sqrt(Math.max(0,1-v*v));
const curva=y=>5-Math.pow(y/108,2)*9;
const petalo=()=>{const N=90,M=48,p=[],ix=[];for(const lado of[1,-1])for(let i=0;i<=N;i++)for(let j=0;j<=M;j++){const t=i/N,a=(j/M)*Math.PI,v=-Math.cos(a);const y=bz(t,8,34,78,108),w=bz(t,0,40,44,0);p.push(v*w,y,lado*zP(t,v)*(lado<0?.5:1)+curva(y))}
 const L=(N+1)*(M+1);for(let l=0;l<2;l++)for(let i=0;i<N;i++)for(let j=0;j<M;j++){const a=l*L+i*(M+1)+j,b=a+1,c=a+M+1,d=c+1;l?ix.push(a,c,b,b,c,d):ix.push(a,b,c,b,d,c)}
 const q=new T.BufferGeometry();q.setAttribute("position",new T.Float32BufferAttribute(p,3));q.setIndex(ix);q.computeVertexNormals();return q};
const pg=petalo();
for(let i=0;i<6;i++){const x=new T.Group();x.rotation.z=i*Math.PI/3;g.add(x);const q=poner(pg,m(i%2?0xffc400:0xffcf08,{side:T.DoubleSide}),[0,0,i%2?-3:1],[1,1,1],x)}
// Altura de la superficie del pétalo en (x,y) para apoyar nervios y puntos.
const sup=(x,y)=>{const R=Math.hypot(x,y);let a=Math.atan2(x,y);const n=Math.round(a/(Math.PI/3));a-=n*Math.PI/3;const X=R*Math.sin(a),Y=R*Math.cos(a);let lo=0,hi=1;for(let i=0;i<30;i++){const t=(lo+hi)/2;bz(t,8,34,78,108)<Y?lo=t:hi=t}const w=bz(lo,0,40,44,0)||1;return zP(lo,Math.min(.98,Math.abs(X)/w))+curva(Y)+((n%2+2)%2?-3:1)};
const blanco=m(0xffffff,{roughness:.3});
const rot=(x,y,d)=>{const a=d*Math.PI/180;return[x*Math.cos(a)+y*Math.sin(a),-x*Math.sin(a)+y*Math.cos(a)]};
const tubo=(pts,R,mat,z=.6)=>{const c=new T.CatmullRomCurve3(pts.map(([x,y])=>new T.Vector3(x,y,sup(x,y)+z)));poner(new T.TubeGeometry(c,60,R,14),mat,[0,0,0])};
for(const d of[0,-62,62,-132,132]){for(const s of[1,-1]){const pts=[];for(let i=0;i<=16;i++){const t=.45+.55*i/16;pts.push(rot(s*bz(t,0,17,15,0),bz(t,0,16,44,62),d))}tubo(pts,1.9,blanco)}
 const[x,y]=rot(0,64,d);poner(new T.SphereGeometry(8.6,40,40),blanco,[x,y,sup(x,y)+2.5],[1,1,.8])}
tubo(Array.from({length:9},(_,i)=>[0,-40-24*i/8]),2,blanco);
// Cara: un botón redondeado y suave.
const RC=48, ZC=17, AL=23; const za=(x,y)=>ZC+AL*Math.sqrt(Math.max(0,1-(x*x+y*y)/(RC*RC)));
poner(new T.SphereGeometry(RC,96,96),m(0xfffbea,{roughness:.45,clearcoat:.35}),[0,0,ZC],[1,1,AL/RC]);
const az=m(0x023867,{roughness:.16,clearcoat:1,clearcoatRoughness:.06});
const linea=(pts,R,mat=az,n=60)=>{const c=new T.CatmullRomCurve3(pts);poner(new T.TubeGeometry(c,n,R,18),mat,[0,0,0]);for(const q of[pts[0],pts.at(-1)])poner(new T.SphereGeometry(R,20,20),mat,[q.x,q.y,q.z])};
const enCara=(pts,z=.4)=>pts.map(([x,y])=>new T.Vector3(x,y,za(x,y)+z));
const bez=(a,b,c,d,n=24)=>Array.from({length:n+1},(_,i)=>[bz(i/n,a[0],b[0],c[0],d[0]),bz(i/n,a[1],b[1],c[1],d[1])]);
const ojo=(s,mx=0,my=0)=>{poner(new T.SphereGeometry(1,48,48),az,[s*16.5+mx,8+my,za(16.5,8)],[6.6,9,4]);poner(new T.SphereGeometry(2.3,24,24),new T.MeshBasicMaterial({color:0xffffff}),[s*16.5+mx+2+(mx?mx*.5:0),11.5+my,za(16.5,8)+3.2]).castShadow=false};
const feliz=s=>linea(enCara(bez([s*16.5-8,5],[s*16.5-5,16],[s*16.5+5,16],[s*16.5+8,5])),2.7);
const ceja=(s,y1,y2)=>linea(enCara([[s*10,y1],[s*17,(y1+y2)/2+1.6],[s*24,y2]]),1.9);
const sonrisa=()=>linea(enCara(bez([-17,-11],[-11,-25],[11,-25],[17,-11])),2.9);
const risa=()=>{ // Boca abierta que sigue la curva de la cara.
 const N=40,M=40,p=[],ix=[];for(let i=0;i<=N;i++)for(let j=0;j<=M;j++){const t=i/N,y=-8-24*t,w=18.5*Math.sqrt(Math.max(0,1-Math.pow(t,2.4)))*Math.min(1,.86+t*1.2),v=j/M*2-1,x=v*w;
  const b=Math.min(1,Math.min(t*9,(1-t)*9,(1-Math.abs(v))*9));p.push(x,y,za(x,y)-1.2+3*Math.sqrt(b*(2-b)))}
 for(let i=0;i<N;i++)for(let j=0;j<M;j++){const a=i*(M+1)+j,c=a+M+1;ix.push(a,c,a+1,a+1,c,c+1)}
 const q=new T.BufferGeometry();q.setAttribute("position",new T.Float32BufferAttribute(p,3));q.setIndex(ix);q.computeVertexNormals();poner(q,m(0x023867,{roughness:.3,clearcoat:.6,side:T.DoubleSide}),[0,0,0]);
 const l=poner(new T.SphereGeometry(1,40,40),m(0xff7d6b,{roughness:.5}),[0,-26,za(0,-26)+1.5],[9,4.4,1.8]);l.rotation.x=.3};
const suelto=(geo,mat,p,sc=[1,1,1])=>poner(geo,mat,p,sc,e);
for(const s of[-1,1]){const c=poner(new T.SphereGeometry(1,40,40),m(0xff9a80,{roughness:.6,clearcoat:.1}),[s*31,-9,za(31,-9)-.6],[7.4,6,2]);c.rotation.y=s*.55;c.castShadow=false}
let giro=0;
if(POSE==="normal"){ojo(-1);ojo(1);sonrisa()}
if(POSE==="saluda"){giro=.16;ojo(-1);feliz(1);risa();
 // El pétalo de arriba a la izquierda se mueve como una mano: dos arcos lo indican.
 for(const R of[100,111]){const p=[];for(let i=0;i<=16;i++){const a=2.12+(i/16)*.34;p.push(new T.Vector3(R*Math.cos(a),R*Math.sin(a),8))}const c=new T.CatmullRomCurve3(p);suelto(new T.TubeGeometry(c,40,2.6,14),blanco,[0,0,0]);for(const q of[p[0],p.at(-1)])suelto(new T.SphereGeometry(2.6,16,16),blanco,[q.x,q.y,q.z])}}
if(POSE==="piensa"){giro=-.12;ojo(-1,3,3);ojo(1,3,3);ceja(-1,25,24);ceja(1,29,31);linea(enCara([[-5,-17],[2,-18],[10,-14.5]]),2.8);
 suelto(new T.SphereGeometry(4.5,40,40),blanco,[58,72,14]);suelto(new T.SphereGeometry(7,40,40),blanco,[71,82,14]);suelto(new T.SphereGeometry(10.5,40,40),blanco,[88,92,14])}
if(POSE==="celebra"){giro=-.1;feliz(-1);feliz(1);risa();
 const col=[0xffffff,0xff7d6b,0x57bf82,0x5fa8ff];[[-90,88,.5,1],[-68,97,-.4,2],[-52,86,.9,0],[-100,66,-.9,3],[88,88,-.6,3],[66,97,.4,0],[54,84,-.9,1],[99,68,.8,2],[-98,-88,.7,0],[-72,-98,-.5,1],[96,-90,-.4,2],[70,-100,.9,3],[-54,-88,.2,3],[54,-90,-.2,0]].forEach(([x,y,z,c],i)=>{const q=i%3===0?suelto(new T.SphereGeometry(4.6,30,30),m(col[c]),[x,y,16]):suelto(new T.CapsuleGeometry(2.9,8,8,20),m(col[c]),[x,y,16]);q.rotation.set(.3,.3,z)})}
if(POSE==="nose"){giro=.12;ojo(-1,-2,-1);ojo(1,-2,-1);ceja(-1,28,23);ceja(1,28,23);linea(enCara([[-11,-19],[-5,-16],[1,-18.5],[6,-16],[11,-18]]),2.7);
 const p=[[-9,8],[-8,15],[0,19],[9,14],[7,5],[1,0],[0,-7]].map(([x,y])=>new T.Vector3(83+x*.98,82+y*.98,14));const c=new T.CatmullRomCurve3(p);suelto(new T.TubeGeometry(c,80,4.1,18),blanco,[0,0,0]);for(const q of[p[0],p.at(-1)])suelto(new T.SphereGeometry(4.1,20,20),blanco,[q.x,q.y,q.z]);suelto(new T.SphereGeometry(5,24,24),blanco,[83,65,14])}
g.rotation.set(-.05,.12,giro); r.render(e,cam); window.listo=true;
