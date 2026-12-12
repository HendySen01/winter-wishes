uniform float clockTime, elapsed, pixels, brightness, widthScale, reveal, pulse;
uniform vec2 launchPoint;
uniform vec3 primary, pearl, ribbonColor;
attribute vec4 detail;
varying vec3 pigment;
varying float power, flare;

// Ease both ends so the light briefly rests before dispersal.
vec3 spiral(float t){
 float u=t*t*(3.-2.*t);
 float a=13.8*u+1.57;
 float r=.08+sin(u*3.14159)*(1.96-u*1.24);
 return vec3(cos(a)*r,.38+4.13*u,sin(a)*r);
}

void main(){
 float phase=detail.x, seed=detail.y, weight=detail.z, offset=detail.w;
 vec3 p=position;
 float glint=.5+.5*sin(phase+clockTime*(.9+offset));
 float size=2.+seed*2.;
 flare=0.;
 power=1.;
 pigment=mix(primary,pearl,pow(seed,5.));
 #ifdef FAN
 // Spread from the last point of the spiral, then settle by branch height.
 float launch=2.2+offset*.7;
 float spread=smoothstep(launch,launch+1.55,elapsed);
 float delay=3.32+position.y*.51+offset*.35;
 float gather=smoothstep(delay,delay+1.06,elapsed);
 if(gather<1.){
   float angle=phase+1.6*spread+gather*1.2;
   float radius=(.6+seed*2.8)*spread;
   vec3 drift=vec3(cos(angle)*radius,4.5+spread*(offset*5.9-5.),sin(angle)*radius);
   p=mix(drift,position,gather);
 }
 float tip=smoothstep(.35,.95,weight);
 flare=step(.994,seed);
 float mist=step(seed,.08);
 size=(3.2+2.35*seed+flare*9.+mist*26.)*(.88+.23*glint);
 power=smoothstep(.08,.8,spread)*mix(.32,(.22+.44*tip)*(.74+.26*glint)+flare*.35,gather);
 power*=(1.-mist*.95)*(1.-.61*smoothstep(3.,4.65,p.y)*gather);
 pigment=mix(pigment,pearl,.12*tip);
 if(mist>.5)pigment=primary;
 #endif
 #ifdef RIBBON
 float flow=.5+.5*cos(42.*offset-clockTime*1.45);
 pigment=mix(ribbonColor,pearl,seed*.7);
 power=smoothstep(offset-.03,offset+.015,reveal)*(.39+.21*flow);
 size=(3.6+3.*weight+3.*pow(flow,6.))*widthScale;
 #endif
 #ifdef HEART
 vec3 center=vec3(0.,HEART_Y,0.);
 vec3 source=vec3(cos(phase),offset-.6,sin(phase))*(1.-reveal);
 p=center+(p-center)*pulse+source;
 pigment=mix(primary,pearl,seed*seed*.82);
 size=2.6+seed*3.65+step(seed,.08)*17.;
 power=reveal*(.23+.32*weight*weight)*(1.-.905*step(seed,.08))*(.8+.2*glint);
 #endif
 #ifdef TRAIL
 float age=offset*.84;
 float t=clamp((elapsed-age)/2.45,0.,1.);
 p=spiral(t)+position*(.045+offset*.29);
 pigment=mix(primary,pearl,seed);
 power=(1.-offset)*(.4+seed*.52)*smoothstep(age,age+.12,elapsed)*(1.-smoothstep(2.45,3.4,elapsed));
 size=2.+weight*6.;
 if(offset==0.){
    size=114.;
    power=1.-smoothstep(2.45,3.3,elapsed);
    pigment=primary;
    flare=1.;
 }
 #endif
 vec4 mv=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*mv;
 #ifdef TRAIL
 float lift=smoothstep(0.,.72,elapsed-age);
 gl_Position.xy=mix(launchPoint*gl_Position.w,gl_Position.xy,lift);
 gl_Position.y+=.16*sin(lift*3.14159)*gl_Position.w;
 #endif
 #ifdef RIBBON
 vec2 radial=normalize(position.xz);
 float facing=(mat3(modelViewMatrix)*vec3(radial.x,0.,radial.y)).z;
 power*=.14+.86*smoothstep(-.1,.88,facing);
 power*=1.-.5*smoothstep(3.55,4.6,p.y);
 #endif
 gl_PointSize=clamp(size*pixels*9.5/max(1.,-mv.z),1.,150.);
 power*=brightness;
}
