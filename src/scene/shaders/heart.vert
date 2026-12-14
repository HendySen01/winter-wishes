uniform float clockTime, elapsed, pixels, brightness, widthScale, reveal, pulse;
uniform float spread, rhythm, driftTime;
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
 float launchSpread=smoothstep(launch,launch+1.55,elapsed);
 float delay=3.32+position.y*.51+offset*.35;
 float gather=smoothstep(delay,delay+1.06,elapsed);
 if(gather<1.){
   float angle=phase+1.6*launchSpread+gather*1.2;
   float radius=(.6+seed*2.8)*launchSpread;
   vec3 drift=vec3(cos(angle)*radius,4.5+launchSpread*(offset*5.9-5.),sin(angle)*radius);
   p=mix(drift,position,gather);
 }
 float tip=smoothstep(.35,.95,weight);
 flare=step(.994,seed);
 float mist=step(seed,.08);
 size=(3.2+2.35*seed+flare*9.+mist*26.)*(.88+.23*glint);
 power=smoothstep(.08,.8,launchSpread)*mix(.32,(.22+.44*tip)*(.74+.26*glint)+flare*.35,gather);
 power*=(1.-mist*.95)*(1.-.61*smoothstep(3.,4.65,p.y)*gather);
 pigment=mix(pigment,pearl,.12*tip);
 if(mist>.5)pigment=primary;
 if(spread>0.){
   // Unfurl the fans in alternating arcs. Keep a loose spray around each tip.
   float s=spread*(1.+(1.-spread)*(.5-offset));
   float turn=s*(1.05*sin(p.y*2.8)+.18*sin(driftTime*.55+p.y));
   vec2 radial=p.xz/max(.05,length(p.xz));
   vec2 petal=radial*(.47+weight*1.12+.35*sin(p.y*3.));
   petal+=vec2(cos(phase),sin(phase))*(.14+.38*seed);
   p.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*mix(p.xz,petal,s);
   p.y+=s*(.29-.11*p.y+.19*sin(phase+driftTime*.73)+.24*(seed-.5));
   size*=1.+.16*s;
   power*=1.+s*(.24*tip-.19);
 }
 power*=1.+rhythm*(.05+.12*tip);
 #endif
 #ifdef RIBBON
 float flow=.5+.5*cos(42.*offset-clockTime*1.45);
 pigment=mix(ribbonColor,pearl,seed*.7);
 power=smoothstep(offset-.03,offset+.015,reveal)*(.39+.21*flow);
 power*=(1.-spread)*(1.+.24*rhythm);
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
