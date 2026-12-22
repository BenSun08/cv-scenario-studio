import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {chassis} from '../../src/visual/bus.ts'
import {Parts} from '../../src/visual/geometry.ts'
import {layouts} from '../../src/assets/vehicle-layout.ts'
import sideSrc from '../../src/assets/vehicle/artic-4-side.png?inline'
import topSrc from '../../src/assets/vehicle/artic-4-top.png?inline'
import {doorList,doorX,stop} from './order.js'
const layout=layouts[3]
const V=(...v)=>new T.Vector3(...v)
function stage3D(canvas,loss){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'})
 renderer.setPixelRatio(Math.min(2,Math.max(1.5,devicePixelRatio)))
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.05,160)
 const ctrl=new OrbitControls(camera,canvas)
 ctrl.enablePan=false;ctrl.minDistance=5;ctrl.maxDistance=64
 ctrl.minPolarAngle=.14;ctrl.maxPolarAngle=Math.PI/2-.04
 const material=new T.MeshPhongMaterial({vertexColors:true,shininess:36,specular:0x323b46})
 const mesh=(geometry,mat=material,p=scene)=>{const o=new T.Mesh(geometry,mat);p.add(o);return o}
 const keyLight=new T.DirectionalLight(0xffffff,2.05),rim=new T.DirectionalLight(0xc8eaff,1.5)
 keyLight.position.set(-6,10,6);rim.position.set(5,5,-6)
 scene.add(new T.HemisphereLight(0xe9f4ff,0x8997af,1.65),keyLight,rim)
 const body=mesh(chassis(layout))
 let cutaway
 const grid=mesh(new T.PlaneGeometry(120,120),new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  vertexShader:'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 p;void main(){vec2 g=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.001)); float l=1.-min(min(g.x,g.y),1.);float f=1.-smoothstep(1.,15.,length(p*vec2(.72,1.)));float dist=length(max(abs(p)-vec2(8.4,.91),0.));float shadow=.92*(1.-smoothstep(.05,1.45,dist));gl_FragColor=vec4(mix(vec3(.36,.65,.82),vec3(.005,.015,.035),min(shadow*3.,1.)),max(l*f*.25,shadow));}'
 }))
 grid.position.x=9;grid.rotation.x=-Math.PI/2
 const vestibules=new T.Group()
 scene.add(vestibules)
 const doors=doorX.slice(1).map(x=>{
  const group=new T.Group();group.position.x=x;scene.add(group)
  const frame=new Parts()
  frame.box(0,.38,1.1,1.36,.15,.43,'#8193ab')
  frame.box(0,.462,1.337,1.35,.044,.022,'#ffbf37')
  frame.box(0,2.73,1.25,1.33,.16,.13,'#0a1628')
  const vestibule=new Parts()
  vestibule.box(x,2.04,.93,1.18,1.00,.036,'#203449',0,'#65849c')
  vestibule.box(x,2.27,.96,1.2,.045,.045,'#172a3c')
  vestibule.box(x,.61,.955,1.18,.31,.1,'#253548')
  vestibule.box(x,.54,1.057,1.08,.05,.14,'#93a7ba')
  vestibule.box(x,2.55,1.05,1,.047,.072,'#ffbc3f')
  for(const side of [-1,1]){
    vestibule.box(x+side*.32,1.23,.994,.31,.72,.096,'#124075',.034,'#1974af')
    vestibule.box(x+side*.32,.855,1.028,.33,.088,.16,'#9baebf',.032)
    vestibule.box(x+side*.437,1.54,1.08,.035,2.08,.044,'#ffbc37')
  }
  mesh(vestibule.build(),material,vestibules)
  const leaves=[]
  for(const sign of [-1,1]){
   frame.box(sign*.65,1.51,1.245,.065,2.4,.12,'#091322')
   frame.box(sign*.51,1.54,1.045,.043,2.25,.045,'#ffb121')
   const part=new Parts()
   part.box(-sign*.305,0,0,.608,2.24,.1,'#0c141d',.025)
   part.box(-sign*.305,.061,.06,.511,1.9,.022,'#11293d',.012,'#628198')
   part.box(-sign*.305,-.215,.075,.56,.042,.017,'#142333')
   part.box(-sign*.542,.015,.09,.026,.336,.035,'#dce4ed')
   const leaf=mesh(part.build(),material,group)
   leaf.position.set(sign*.61,1.54,1.255)
   leaves.push({sign,leaf})
  }
  mesh(frame.build(),material,group)
  const light=mesh(new T.BoxGeometry(1.22,.055,.035),new T.MeshBasicMaterial({color:0x28caff}),group)
  light.position.set(0,2.74,1.323)
  const hit=mesh(new T.BoxGeometry(1.32,2.42,.35),new T.MeshBasicMaterial({color:0x21cffd,transparent:true,opacity:0,depthWrite:false}),group)
  hit.position.set(0,1.55,1.3)
  return {leaves,light,hit}
 })
 let width=1,height=1,dirty=true,hot=-1,focus=-1,inside=false
 const ray=new T.Raycaster()
 const world=(x,y,z)=>{const p=V(x,y,z).project(camera);return [(p.x+1)*width/2,(1-p.y)*height/2]}
 function setup(n=0){
  focus=n
  const distance=n?Math.max(2.45,1.75/camera.aspect)/.26795:Math.max(10.5/camera.aspect,inside?6.55:4.04)/.26795
  const angle=n?V(-.135,inside?.92:.15,1):V(inside?-.31:-.55,inside?1.32:.305,1)
  ctrl.target.set(n?doorX[n]:inside?8.45:7.72,n?1.54:1.55,n?1.2:0)
  camera.position.copy(ctrl.target).addScaledVector(angle.normalize(),distance)
  ctrl.update();dirty=true
 }
 function tools(id){
  if(id==='inside'){
   inside=!inside
   if(!cutaway){
    cutaway=mesh(chassis(layout,true))
    const trim=new Parts()
    for(const x of [1.9,3.85,5.4,7.35,8.9,11.5,13.32,15.4,16.03]){
      trim.box(x,1.49,.42,.053,2.08,.053,'#ffc343',.022)
      trim.box(x,1.54,.425,.16,.21,.12,'#f7ac18',.04)
      trim.box(x,1.54,.51,.105,.14,.059,'#b91e25',.019)
    }
    mesh(trim.build(),material,cutaway)
   }
   body.visible=vestibules.visible=!inside;cutaway.visible=inside;setup(0)
  }
  if(id==='reset'){if(inside){inside=false;body.visible=vestibules.visible=true;cutaway.visible=false}setup()}
  if(id==='in'||id==='out'){
    camera.position.sub(ctrl.target).multiplyScalar(id==='in'?.8:1.25).add(ctrl.target)
  }
  if(id==='turn')camera.position.sub(ctrl.target).applyAxisAngle(V(0,1,0),.25).add(ctrl.target)
  if(typeof id==='number')setup(id)
  ctrl.update();dirty=true
  return inside
 }
 ctrl.addEventListener('change',()=>dirty=true)
 const hitAt=e=>{
  if(camera.position.z<1.45)return -1
  const r=canvas.getBoundingClientRect()
  ray.setFromCamera(new T.Vector2((e.clientX-r.left)/width*2-1,1-2*(e.clientY-r.top)/height),camera)
  return doors.findIndex(d=>ray.intersectObject(d.hit,false).length)
 }
 let down=null
 canvas.onpointerdown=e=>{down=e.button===0&&e.isPrimary?[e.clientX,e.clientY,hitAt(e)]:null}
 canvas.onpointercancel=()=>{down=null}
 canvas.onpointermove=e=>{
  if(down&&Math.hypot(down[0]-e.clientX,down[1]-e.clientY)>4)down[2]=-1
  if(!e.buttons){const h=hitAt(e);if(h!==hot){hot=h;dirty=true;canvas.style.cursor=h<0?'grab':'pointer'}}
 }
 canvas.onpointerleave=()=>{hot=-1;dirty=true}
 canvas.onpointerup=e=>{
  if(down&&down[2]>=0&&down[2]===hitAt(e)&&Math.hypot(down[0]-e.clientX,down[1]-e.clientY)<5)canvas.operate(down[2]+1)
  down=null
 }
 canvas.addEventListener('webglcontextlost',loss)
 let last=''
 function render(w,W,H,want){
  if(width!==W||height!==H){
   width=W;height=H;renderer.setSize(W,H,false);camera.aspect=W/H;camera.updateProjectionMatrix();setup(focus>0?focus:0)
  }
  const key=doorList(w).map(d=>d.position+'_'+d.blocked).join('|')+want
  if(last!==key)dirty=true
  if(!dirty)return
  doors.forEach(({leaves,light,hit},i)=>{
   const d=w.doors[i+1]
   for(const {leaf,sign} of leaves){
    leaf.rotation.y=-sign*d.position*1.45
    leaf.position.z=1.255+.13*d.position
   }
   const glow=d.blocked?0xff5151:want===-1||want===i+1||hot===i?0x38d5ff:d.position>0?0xffbb38:0x5bd5ff
   hit.material.color.setHex(glow)
   hit.material.opacity=d.blocked?.24:want===-1||want===i+1?.25:hot===i?.18:0
   light.material.color.setHex(glow)
  })
  renderer.render(scene,camera);dirty=false;last=key
 }
 // The exterior STOP marker on door 2 travels with its front leaf.
 function panelPoint(n){
  const leaf=doors[n-1].leaves[0].leaf
  const p=leaf.localToWorld(V(.43,-.09,.12))
  return world(p.x,p.y,p.z)
 }
 return {render,world,panelPoint,tools,get inside(){return inside},get z(){return camera.position.z}}
}
export function attachVehicle(root,read,act,loss){
 const gl=root.querySelector('.model'),flat=root.querySelector('.flat')
 const sheets=[sideSrc,topSrc].map(src=>{const img=new Image();img.src=src;return img})
 let state,raf,fatal=false,stamp='',lastScene
 function fallback(){if(fatal)return;fatal=true;state=null;loss()}
 gl.operate=n=>act('door:'+n)
 try{state=stage3D(gl,fallback)}catch{fallback()}
 const ctx=flat.getContext('2d')
 const place=(node,x,y,shown=true)=>{
  if(!node)return
  node.style.visibility=shown?'visible':'hidden'
  node.style.transform='translate3d('+x.toFixed(1)+'px,'+y.toFixed(1)+'px,0) translate(-50%,-50%)'
 }
 function frame(){
  raf=requestAnimationFrame(frame)
  const {w,view,want,scene}=read()
  const W=root.clientWidth,H=root.clientHeight
  if(!W||!H)return
  const is3d=view==='3d'&&state,top=view==='top'
  let pt
  if(is3d){
   if(scene!==lastScene&&w.scene&&state.z<1.45)state.tools('reset')
   lastScene=scene
   gl.hidden=false;flat.hidden=true
   try{state.render(w,W,H,want);pt=state.world}catch{fallback();return}
  }else{
   gl.hidden=true;flat.hidden=false
   const img=sheets[top?1:0]
   if(!img.naturalWidth)return
   const scale=Math.min(.948*W/img.naturalWidth,(H-74)/(img.naturalHeight/2))
   const h=img.naturalHeight*scale/2,bw=img.naturalWidth*scale,ox=(W-bw)/2,oy=(H-h)/2
   const key=view+W+'_'+H+doorList(w).map(d=>d.position.toFixed(2)).join(',')
   if(stamp!==key){
    flat.width=W*2;flat.height=H*2;ctx.setTransform(2,0,0,2,0,0)
    ctx.drawImage(img,0,0,img.width,img.height/2,ox,oy,bw,h)
    const masks=layout.views[top?'top':'side'].doors
    for(const d of doorList(w)){
     const m=masks[d.n-1].mask
     const x=ox+bw*m.left,y=oy+h*m.top,width=bw*(m.right-m.left),height=h*(m.bottom-m.top)
     if(d.position>0){
      ctx.save()
      ctx.beginPath();ctx.rect(x+width*(1-d.position)*.5,y,width*d.position,height);ctx.clip()
      ctx.clearRect(x,y,width,height);ctx.drawImage(img,0,img.height/2,img.width,img.height/2,ox,oy,bw,h);ctx.restore()
     }
    }
    stamp=key
   }
   pt=(x,y,z)=>[ox+(x+.5)/19*bw,oy+h*(top?(y>=3?.08:.5+z*.2):1-(y+.25)/4)]
  }
  if(!pt)return
  let prev=-100
  root.querySelectorAll('[data-pin]').forEach(node=>{
   const d=w.doors[+node.dataset.pin]
   const [x,y]=pt(d.x,3.25,1.37)
   const compact=x-prev<Math.max(50,node.offsetWidth+6)
   const show=(!is3d||state.z>1.4)&&x>=22&&x<W-22&&y>0&&y<H&&x-prev>22
   place(node,Math.min(W-node.offsetWidth/2-4,Math.max(node.offsetWidth/2+4,x)),Math.max(55,y-23-(compact?26:0)),show)
   if(show)prev=x
  })
  const cab=root.querySelector('.cab')
  if(cab){const [x,y]=pt(.25,1.95,1.36);place(cab,Math.max(25,x),y,stop(w)&&x>0&&x<W)}
  const node=root.querySelector('[data-point]')
  if(scene&&node){
   const loc=scene.button
   const panel=loc.mount==='outer panel'
   const along=loc.x-(panel?.42*w.doors[scene.door].position:0)
   const [x,y]=panel&&is3d?state.panelPoint(scene.door):pt(along,1.45,(top||is3d&&state.inside)&&!scene.out?loc.side:1.43)
   const show=x>9&&x<W-9&&y>26&&y<H-20&&(!is3d||state.z>1.4)
   place(node,x,y,show)
  }
 }
 frame()
 return {tools:id=>state?.tools(id),stop:()=>cancelAnimationFrame(raf)}
}
