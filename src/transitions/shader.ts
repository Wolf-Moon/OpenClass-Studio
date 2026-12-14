/** Self-contained shader factory, embedded verbatim in offline HTML. */
export function transitionShader() {
  return `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 uv;
uniform sampler2D oldImage,newImage,shapeImage;
uniform float progress,mode,intensity,count,softness,angle,stagger,seed,reverse,shapeKind;
uniform vec2 center,resolution;
uniform vec3 tint;
uniform float tintAlpha;
const float PI=3.14159265;
float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){return fract(sin(dot(p+seed,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.57+noise(p*2.03)*.28+noise(p*4.11)*.15;}
mat2 rot(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
vec4 A(vec2 p){return texture2D(oldImage,clamp(p,vec2(0),vec2(1)));}
vec4 B(vec2 p){return texture2D(newImage,clamp(p,vec2(0),vec2(1)));}
float lum(vec4 c){return dot(c.rgb,vec3(.299,.587,.114));}
vec4 blurImage(vec2 p,float r,bool incoming){vec4 c=vec4(0);for(int i=0;i<9;i++){float a=float(i)*2.*PI/9.;vec2 q=p+vec2(cos(a),sin(a))*r;c+=incoming?B(q):A(q);}return c/9.;}
void main(){
 float p=progress;
 if(p<=0.){gl_FragColor=A(uv);return;}if(p>=1.){gl_FragColor=B(uv);return;}
 vec2 dir=vec2(cos(angle),sin(angle));
 vec2 q=uv-center;float aspect=resolution.x/resolution.y;
 vec2 aq=q*vec2(aspect,1);float d=length(aq),theta=atan(aq.y,aq.x);
 float strength=intensity/100.,n=count,soft=.001+softness*.003, wave=sin(p*PI);
 float sweep=dot(uv-.5,dir)*.5+.5;
 vec4 a=A(uv),b=B(uv),outColor=mix(a,b,p);
 float m=0.,edge=0.;
 if(mode<.5){ // seeded granular dissolve
  float v=hash(floor(uv*n*5.));m=smoothstep(v-soft,v+soft,p);outColor=mix(a,b,m);
 }else if(mode<1.5){ // irregular advancing char / flame front
  float v=sweep*.5+fbm(uv*n)*.5;float h=p*(1.+2.*soft)-soft-v;
  m=smoothstep(-soft,soft,h);edge=exp(-abs(h)*70./(.2+strength));
  outColor=mix(a,b,m);outColor.rgb=mix(outColor.rgb*.6,outColor.rgb,1.-exp(-abs(h)*15.));outColor.rgb+=tint*edge*1.7;
 }else if(mode<2.5){ // ink branching / capillary edge
  float v=d/(1.+aspect*.3)+fbm(rot(angle)*q*n)*(.1+strength*.35);m=smoothstep(v-soft,v+soft,p*1.6);outColor=mix(a,b,m);
 }else if(mode<3.5){ // brush path is rasterized as travel-time field
  vec4 stroke=texture2D(shapeImage,uv);float v=stroke.r;
  m=smoothstep(v-soft,v+soft,p);outColor=mix(a,b,m);
 }else if(mode<4.5){
  vec2 z=rot(angle)*aq/(max(.001,p)*3.);float shape;
  if(shapeKind<.5)shape=length(z);else if(shapeKind<1.5)shape=abs(z.x)+abs(z.y);
  else if(shapeKind<2.5)shape=length(z)/(.65+.25*cos(5.*atan(z.y,z.x)));
  else {vec2 t=z*.5+.5;shape=(t.x<0.||t.x>1.||t.y<0.||t.y>1.)?1.:1.-texture2D(shapeImage,t).r;}
  m=shapeKind<2.5?1.-smoothstep(.45-soft,.45+soft,shape):1.-smoothstep(.5-soft,.5+soft,shape);
  m=max(m,smoothstep(.82,1.,p));outColor=mix(a,b,m);
 }else if(mode<5.5){ // alternate strips with stagger
  vec2 z=rot(angle)*(uv-.5)+.5;float row=floor(z.y*n),local=fract(z.y*n);
  float t=sat((p-stagger*hash(vec2(row,0)))/(1.-stagger));float x=mod(row,2.)<1.?z.x:1.-z.x;
  m=1.-smoothstep(t-soft,t+soft,x);outColor=mix(a,b,m);
 }else if(mode<6.5){
  vec2 cell=floor(uv*n),f=fract(uv*n);float start=hash(cell)*stagger;
  float t=sat((p-start)/(1.-stagger));m=1.-smoothstep(t-soft,t+soft,max(abs(f.x-.5),abs(f.y-.5))*2.);outColor=mix(a,b,m);
 }else if(mode<7.5){
  float v=sweep+.03*strength*sin(dot(uv,vec2(-dir.y,dir.x))*n*PI);
  m=1.-smoothstep(p-soft,p+soft,v);outColor=mix(a,b,m);outColor.rgb+=tint*exp(-abs(v-p)*150./(.2+strength));
 }else if(mode<8.5){ // rotating individual slats with surface shading
  vec2 z=rot(angle)*(uv-.5)+.5;float row=floor(z.y*n),t=sat((p-stagger*hash(vec2(row)))/(1.-stagger));
  float c=cos(t*PI),f=fract(z.y*n)-.5;vec2 sampleUV=uv+rot(-angle)*vec2(0.,(f/max(.03,abs(c))-f)/n);
  outColor=abs(f)<abs(c)*.5?(c>0.?A(sampleUV):B(sampleUV))*vec4(vec3(.4+.6*abs(c)),1):b;
 }else if(mode<9.5){ // rotating polygonal iris with blade ribs
  float sectors=max(3.,n),ang=theta+angle+p*strength*2.;float r=cos(PI/sectors)/cos(mod(ang,2.*PI/sectors)-PI/sectors);
  float reach=length(max(center,1.-center)*vec2(aspect,1.));float v=d/(r*reach*1.1);m=1.-smoothstep(p-soft,p+soft,v);outColor=mix(a,b,m);
  outColor.rgb+=tint*exp(-abs(v-p)*160.)*.8;
 }else if(mode<10.5){
  float twist=wave*(.5+strength*8.)*exp(-d*(1.+n*.1));vec2 z=rot(twist)*aq/vec2(aspect,1)+center;
  outColor=mix(A(z),B(rot(-twist)*aq/vec2(aspect,1)+center),p);
 }else if(mode<11.5){
  vec2 z=uv+normalize(aq+vec2(.0001))/vec2(aspect,1)*sin(d*n*PI-p*18.)*wave*strength*.08;
  outColor=mix(A(z),B(z),p);
 }else if(mode<12.5){
  vec2 z=uv+vec2(fbm(uv*n*.5+vec2(p*2.,0)),fbm(uv*n*.5+vec2(9,p*2.)))-.5;
  z=mix(uv,z,wave*strength*.4);float t=smoothstep(-.2,.2,p-sweep+(noise(uv*n)-.5)*strength*.6);outColor=mix(A(z),B(z),t);
 }else if(mode<13.5){
  float w=sin(dot(uv,dir)*n+p*PI*2.);vec2 z=uv+vec2(-dir.y,dir.x)*w*wave*strength*.12;
  outColor=mix(A(z),B(z),p);outColor.rgb*=1.-wave*.3*(1.-w);
 }else if(mode<14.5){
  float radius=.12+p*1.8,inside=1.-smoothstep(radius-.12,radius,d);vec2 z=center+q/(1.+wave*strength*inside*2.);
  outColor=mix(A(z),B(z),p);outColor.rgb+=vec3(exp(-abs(d-radius)*90.)*wave*.3);
 }else if(mode<15.5){ // alternating accordion folds, compressed UV and crease shadows
  vec2 z=rot(angle)*(uv-.5)+.5;float width=max(.001,1.-p),u=(z.x-.5)/width+.5;
  float cell=floor(u*n),f=fract(u*n);float fold=mod(cell,2.)<1.?f:1.-f;
  vec2 tex=uv+rot(-angle)*vec2(u-z.x, sin(fold*PI)*wave*strength*.06);
  outColor=abs(z.x-.5)<width*.5?A(tex)*vec4(vec3(.45+.55*abs(cos(fold*PI))),1.):b;
 }else if(mode<16.5){ // cylindrical corner curl: front, curved back and cast shadow
  vec2 axis=normalize(dir+vec2(.001)),perp=vec2(-axis.y,axis.x);float u=dot(uv-.5,axis)+.5;
  float bend=1.-p*1.5;float radius=.025+strength*.15;float distance=u-bend;
  outColor=b;outColor.rgb*=1.-.35*exp(-abs(distance)*35.);
  if(distance<0.)outColor=a;
  else if(distance<PI*radius){float phi=distance/radius;float mapped=bend+sin(phi)*radius;
   vec2 z=uv+axis*(mapped-u)+perp*sin(phi)*radius*.3;
   if(phi<PI*.5)outColor=A(z)*vec4(vec3(.7+.3*cos(phi)),1.);
   else {vec3 paper=mix(A(z).rgb,tint,.8*tintAlpha);outColor=vec4(paper*(.65+.35*abs(cos(phi))),1.);}
  }
 }else if(mode<17.5){
  float factor=1.+wave*strength*6.*d*d;vec2 z=center+q/factor;outColor=mix(A(z),B(center+q*factor),p);
 }else if(mode<18.5){ // seeded triangular fracture cells, displaced and rotated
  vec2 cell=floor(uv*n),f=fract(uv*n);float tri=step(f.x,f.y);vec2 id=cell+tri*.37;
  float t=sat((p-stagger*hash(id))/(1.-stagger));vec2 c=(cell+.5)/n;
  vec2 drift=normalize(c-center+vec2(.001))*t*t*(.5+strength*2.)/n;
  vec2 z=c+rot(t*(hash(id+2.)-.5)*10.)*(uv-c-drift);
  vec2 check=floor(z*n);float inside=1.-step(.1,length(check-cell));inside*=1.-step(.1,abs(step(fract(z.x*n),fract(z.y*n))-tri));
  outColor=mix(b,A(z),inside*(1.-t));
 }else if(mode<19.5){
  vec2 cell=floor(uv*n),c=(cell+.5)/n;float t=sat((p-stagger*hash(cell))/(1.-stagger));
  vec2 z=c+(uv-c)/max(.001,t)+vec2(sin(hash(cell)*6.),cos(hash(cell)*6.))*(1.-t)*(.5+strength)/n;
  float inside=1.-step(.1,length(floor(z*n)-cell));outColor=mix(a,B(z),inside);
 }else if(mode<20.5){
  vec2 cell=floor(uv*n),f=fract(uv*n)-.5;float t=sat((p-stagger*hash(cell))/(1.-stagger));float c=cos(t*PI);
  vec2 z=(cell+.5+vec2(f.x/max(.01,abs(c)),f.y))/n;
  outColor=abs(f.x)<abs(c)*.5?(c>0.?A(z):B(z))*vec4(vec3(.4+.6*abs(c)),1.):mix(a,b,p);
 }else if(mode<21.5){
  vec2 cell=floor(uv*n),c=(cell+.5)/n;float t=sat((p-stagger*hash(cell))/(1.-stagger));
  vec2 z=c+rot(t*PI*strength)*(uv-c-dir*t*(.4+strength)/n);float inside=1.-step(.1,length(floor(z*n)-cell));outColor=mix(b,A(z),inside*(1.-t));
 }else if(mode<22.5){
  vec2 z=rot(angle)*(uv-.5);float side=sign(z.x),width=(1.-p)*.5;float local=(abs(z.x)-p*.5)/max(.01,1.-p);
  vec2 tex=uv+rot(-angle)*vec2(side*local-z.x,0.);float curtain=step(p*.5,abs(z.x));
  outColor=mix(b,A(tex)*vec4(vec3(1.-wave*strength*.35*(.5+.5*cos(local*n*PI))),1.),curtain);
 }else if(mode<23.5){
  vec2 z=center+q/(1.+p*(1.+strength*6.)),zb=center+q/max(.1,p);outColor=mix(A(z),B(zb),p);
 }else if(mode<24.5){
  float cells=max(2.,(1.-wave)*200.+(1.-strength)*30.+2.);vec2 z=(floor(uv*cells)+.5)/cells;outColor=mix(A(z),B(z),p);
 }else if(mode<25.5){
  vec2 cell=floor(uv*n),c=(cell+.5)/n;float t=sat((p-stagger*hash(cell))/(1.-stagger));vec2 z=mix(c,uv,t);outColor=mix(A(c),B(z),t);
 }else if(mode<26.5){
  float line=floor(uv.y*n*2.),j=(hash(vec2(line,floor(p*12.)))-.5)*wave*strength*.2;
  vec2 z=uv+vec2(j,0),offset=vec2(wave*strength*.015,0);
  outColor=mix(A(z),B(z),p);outColor.r=mix(A(z+offset).r,B(z+offset).r,p);outColor.b=mix(A(z-offset).b,B(z-offset).b,p);
 }else if(mode<27.5){
  vec2 e=vec2(1.)/resolution*(1.+strength*3.);float edgeV=abs(lum(B(uv+e))-lum(B(uv-e)))+abs(lum(B(uv+vec2(e.x,-e.y)))-lum(B(uv-vec2(e.x,-e.y))));
  vec4 drawing=vec4(mix(vec3(1),tint,sat(edgeV*(4.+n))),1);drawing=mix(a,drawing,tintAlpha);outColor=p<.5?mix(a,drawing,p*2.):mix(drawing,b,(p-.5)*2.);
 }else if(mode<28.5){
  float v=reverse>.5?1.-lum(a):lum(a);m=smoothstep(v-soft,v+soft,p*(1.+2.*soft)-soft);outColor=mix(a,b,m);
 }else if(mode<29.5){outColor=mix(blurImage(uv,wave*strength*.08,false),blurImage(uv,wave*strength*.08,true),p);
 }else if(mode<30.5){
  vec2 cell=floor(uv*n*2.),c=(cell+.5)/(n*2.);vec2 drift=(vec2(hash(cell),hash(cell+7.))-.5)*p*strength*2.;
  vec2 z=uv-drift;float dotMask=1.-smoothstep(.35,.5,length(fract(z*n*2.)-.5));outColor=mix(b,A((floor(z*n*2.)+.5)/(n*2.)),dotMask*(1.-p));
 }else if(mode<31.5){
  vec2 cell=floor(uv*n*4.);float v=hash(cell),t=sat((p-v*.5)*2.);vec2 z=uv-dir*t*t*strength+vec2(0,sin(v*40.+p*10.)*.03*wave);
  m=smoothstep(v-soft,v+soft,p);outColor=mix(A(z),b,m);
 }else if(mode<32.5){
  outColor=mix(A(center+q/(1.+p*strength*8.)),B(center+q/max(.1,p)),p);
  float rays=pow(max(0.,cos(theta*n+seed)),36.)*smoothstep(.05,1.,d)*wave*strength;outColor.rgb+=tint*rays;
 }else if(mode<33.5){
  outColor=vec4(0);for(int i=0;i<8;i++){float t=float(i)/8.;vec2 z=uv-dir*t*wave*strength*.3;outColor+=mix(A(z),B(z),p)/8.;}
 }else{
  float stripe=sin(dot(uv,vec2(-dir.y,dir.x))*n*PI+sin(sweep*8.+p*6.)*strength*4.);
  float v=sweep+stripe*.08*strength;m=1.-smoothstep(p-soft,p+soft,v);outColor=mix(a,b,m);outColor.rgb+=tint*exp(-abs(v-p)*100.)*wave;
 }
 gl_FragColor=vec4(outColor.rgb,1.);
}`;
}
