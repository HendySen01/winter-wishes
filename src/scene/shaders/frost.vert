uniform float spread, rhythm;
uniform vec2 launchPoint;
uniform vec3 pearl, ribbonColor;
uniform float elapsed, topper, clockTime, pixels, reveal, widthScale, brightness;
attribute vec2 detail;
varying vec3 pigment;
varying float power, flare;
void main(){
  float seed=detail.x, t=detail.y;
  vec4 mv=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*mv;
  float size;
  pigment=pearl;
  flare=1.;
  if(t>=0.){
    vec3 radial=normalize(vec3(position.x,0.,position.z));
    float facing=normalize(mat3(modelViewMatrix)*radial).z;
    float pulse=.5+.5*sin(t*52.-clockTime*1.2);
    size=widthScale*(4.4+seed*2.+pulse*2.);
    flare=step(.992,seed);
    size+=flare*19.;
    power=brightness*smoothstep(0.,.05,reveal)*smoothstep(t-.03,t+.025,reveal)*(.1+.58*smoothstep(-.25,.84,facing));
    pigment=mix(ribbonColor,pearl,seed*.5);
  }else if(t== -1.){
    float lift=smoothstep(0.,1.55,elapsed);
    gl_Position.xy=mix(launchPoint*gl_Position.w,gl_Position.xy,lift);
    size=145.;
    gl_Position.z-=.012;
    power=.32*topper+1.-smoothstep(.1,1.55,elapsed);
  }else{
    float pulse=pow(.5+.5*sin(clockTime*1.37+seed*75.),8.);
    float born=.25+position.y*.62;
    float wave=elapsed*2.98-11.4-position.y;
    size=9.+pulse*29.;
    power=(.14+pulse*.54+exp(-wave*wave))*(smoothstep(born,born+.8,elapsed)*(1.-smoothstep(5.25,5.72,elapsed))+smoothstep(8.45,9.5,elapsed));
  }
  if(t!= -1.)power*=(1.-spread)*(1.+rhythm*.24);
  gl_PointSize=clamp(size*pixels*10./max(1.,-mv.z),1.,148.);
}
