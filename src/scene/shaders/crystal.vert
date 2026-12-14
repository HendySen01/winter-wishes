uniform float elapsed, topper, brightness;
uniform float spread, rhythm, driftTime;
uniform vec3 rose, pearl;
attribute vec4 traits;
varying vec3 light;
varying float depthTint;

mat2 spin(float a){
  float s=sin(a), c=cos(a);
  return mat2(c,s,-s,c);
}

void main(){
  vec3 base=instanceMatrix[3].xyz;
  mat3 axes=mat3(instanceMatrix);
  vec3 local=axes*position;
  // Columns are orthogonal but lengths differ. Apply inverse scale to normals.
  vec3 n=normalize(axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
  float seed=traits.x, phase=traits.y, edge=traits.z;
  float charge=0.;
  if(traits.w>.5){
    base=mix(vec3(0.,FLAKE_Y,0.),base,topper);
    local*=topper;
  }else if(elapsed<8.95){
    float delay=.32+base.y*.59+phase*.49;
    float growth=smoothstep(delay,delay+1.05,elapsed);
    float wake=smoothstep(.05,.65,elapsed)*smoothstep(seed*.64,seed*.64+.42,elapsed);
    float front=elapsed*2.98-11.4-base.y;
    charge=exp(-front*front*2.2);
    float depart=smoothstep(5.28+seed*.47,6.68+seed*.34,elapsed);
    float back=smoothstep(7.04+phase*.69,8.34+phase*.61,elapsed);
    float drift=depart*(1.-back);
    float a=6.283185*seed;
    vec3 d=vec3(cos(a),phase*1.7-.7,sin(a));
    vec3 pivot=axes[1]*.5;
    local=(local-pivot)*mix(.092*wake,1.,growth);
    float turn=drift*(2.7+seed*4.2+.65*(elapsed-6.9));
    local.xy=spin(turn)*local.xy;
    local.xz=spin(turn*.72)*local.xz;
    n.xy=spin(turn)*n.xy;
    n.xz=spin(turn*.72)*n.xz;
    local+=pivot;
    local*=1.-drift*.52;
    base=mix(base+d*.43,base,growth);
    base.y=mix(base.y,2.32+(base.y-2.32)*.66,drift);
    d.y*=.55;
    base+=drift*(d*(1.12+phase*1.55)+vec3(0.,.21*sin(elapsed*2.+a),0.));
    base.xz=spin(drift*(.4+phase+.64*back))*base.xz;
  }
  if(spread>0. && traits.w<.5){
    float s=spread*(1.+(1.-spread)*(seed-.5));
    // Two loose, rising streams with a finer dusting of splinters outside.
    float h=clamp(base.y/4.7,0.,1.);
    float angle=3.14159*step(.5,seed)+h*8.2+.16*driftTime+.5*s;
    angle+= (fract(seed*2.)-.5)*(1.1+4.6*phase*phase);
    float radius=(.78+1.57*phase)*(.52+.48*sin(.45+h*2.93));
    vec3 hub=vec3(cos(angle)*radius,.36+.86*base.y+.15*sin(driftTime*.8+angle)+.35*(phase-.5),sin(angle)*radius);
    vec3 pivot=axes[1]*.5;
    base=mix(base+pivot,hub,s);
    float turn=s*(1.9+phase*3.1+.36*sin(driftTime+angle));
    local=(local-pivot)*(1.-.56*s);
    local.xy=spin(turn)*local.xy;
    local.xz=spin(turn*.83)*local.xz;
    n.xy=spin(turn)*n.xy;
    n.xz=spin(turn*.83)*n.xz;
  }
  vec4 mv=modelViewMatrix*vec4(base+local,1.);
  gl_Position=projectionMatrix*mv;
  vec3 N=normalize(normalMatrix*n);
  vec3 V=normalize(-mv.xyz);
  vec3 R=reflect(-V,N);
  float rim=pow(max(0.,1.-abs(dot(V,N))),3.);
  float key=max(0.,dot(N,vec3(-.48,.78,.4)));
  float streak=pow(max(0.,1.-abs(R.y-.43*R.x-.18)),9.);
  float cold=pow(max(0.,dot(R,vec3(.81,.23,.54))),8.);
  vec3 tint=mix(rose,pearl,seed*seed*.82);
  float cut=.19+.37*key+.19*R.y+.44*position.y;
  float transmission=.65+.42*abs(R.z);
  light=tint*cut*(.35+.63*edge)*transmission;
  light+=pearl*(.55*rim+.72*streak)+vec3(.32,.68,1.)*cold;
  light+=mix(rose,pearl,.45)*(charge*.38+traits.w*.21)+rose*(.06+.08*edge);
  depthTint=position.y+.08*R.x;
  light*=brightness*(1.+rhythm*.13*edge);
}
