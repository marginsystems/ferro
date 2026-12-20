import * as T from 'three'
export function sky() {
  const material = new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
    varying vec3 ray;
    float hash(vec2 p) {
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float fb(vec2 p){
      return noise(p)*.5+noise(p*2.11)*.25+noise(p*4.4)*.125+noise(p*9.21)*.0625+noise(p*19.4)*.03125;
    }
    void main(){
      vec3 d=normalize(ray), c=vec3(-1.14,.86,-3.12),axis=normalize(vec3(-.17,1.,-.03));
      vec3 sun=normalize(vec3(.8,.42,-.16));
      float star=hash(floor(d.xy*900.));
      vec3 col=vec3(.001,.0014,.003)+.32*pow(star,1100.);
      float b=dot(c,d),disc=b*b-dot(c,c)+1.;
      float front=b-sqrt(max(disc,0.));
      if(disc>0. && front>0.){
        vec3 n=d*front-c;
        float lat=dot(n,axis);
        vec2 uv=vec2(n.x*6.,lat*23.);
        float vortex=fb(uv*1.4+3.*fb(uv*.5));
        float y=lat+.051*vortex+.016*sin(uv.x*1.4+lat*18.);
        float band=fb(vec2(uv.x*.38,y*24.))+.18*fb(vec2(uv.x*1.6,y*240.));
        vec3 base=mix(vec3(.29,.095,.054),vec3(1.16,.77,.46),smoothstep(.28,.85,band+.16*vortex));
        float light=max(dot(n,sun),0.);
        col=base*(.024+light*1.22)+pow(1.-max(0.,dot(n,-d)),3.)*vec3(1.3,.78,.42)*(.06+light);
      }
      float t=dot(c,axis)/dot(axis,d);
      vec3 pt=t*d-c;
      float r=length(pt);
      if(t>0. && r>1.19 && r<2.7 && (disc<0.||t<front)){
        float v=pow(noise(vec2(3.,r*550.)),2.)*.42+noise(vec2(4.,r*44.))*.38+.24;
        float density=(r<1.89?.91:r<1.96?.04:r<2.39?.67:.22)*smoothstep(1.19,1.29,r);
        col=mix(col,vec3(.94,.68,.44)*v,density);
      }
      col+=vec3(.012,.008,.006)*exp(-abs(d.y)*11.);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  })
  const dome=new T.Mesh(new T.SphereGeometry(1600,32,18),material)
  dome.renderOrder=-100
  return dome
}
