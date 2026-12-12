varying vec3 pigment;
varying float power, flare;
void main(){
 vec2 q=abs(gl_PointCoord*2.-1.);
 float r=dot(q,q);
 float halo=exp(-4.8*r)*.36;
 float core=exp(-21.*r);
 float crossLight=flare*exp(-24.*min(q.x,q.y)-3.*r);
 gl_FragColor=vec4(pigment+vec3(.23*core*flare),power*(halo+core+.55*crossLight)*(1.-smoothstep(.64,1.,r)));
}
