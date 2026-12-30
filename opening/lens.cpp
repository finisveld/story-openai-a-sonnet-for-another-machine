// Lens and paper pass. Physical units are pixels on a 1920-wide gate.
// Native module has no file, device or network access. Plates are interleaved
// 8-bit ink density and pulp height at twice the nominal gate sampling rate.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <thread>
#include <vector>
using std::min;
using std::max;
using std::abs;
using Byte = uint8_t;

static inline float sat(float x) { return std::clamp(x,0.0f,1.0f); }
static inline float smooth(float a,float b,float x) {
    float t = sat((x-a)/(b-a));
    return t*t*(3.f-2.f*t);
}
static inline float sq(float a) {return a*a;}
static inline float mix(float a,float b,float t) {return a+(b-a)*t;}
static inline Byte channel(float x){return Byte(std::clamp(x+0.5f,0.f,255.f));}
struct Point {float ink, fibre;};
struct Plate{
    const Byte *data, *note;
    int w,h;
    Point tap(float x,float y) const {
        const int i=int(x), j=int(y);
        const auto a=data+2*(j*w+i), b=a+2*w;
        const float dx=x-i,dy=y-j;
        return {mix(mix(a[0],a[2],dx),mix(b[0],b[2],dx),dy),
                mix(mix(a[1],a[3],dx),mix(b[1],b[3],dx),dy)};
    }
    Point sample(float u, float v, float blur, float move) const {
        float x=std::clamp(u*2,25.f,float(w-26)),y=std::clamp(v*2,25.f,float(h-26));
        if(move>.45f) {
            // Keep the bilinear neighbourhood in bounds even on a faster edit.
            move=min(move,24.f);
            float k=0,p=0;
            for(int j=-4;j<=4;j++) {
                auto a=tap(x+j*move*.25f,y+(j%2==0?.59f:-.59f)*blur);
                k+=a.ink;p+=a.fibre;
            }
            return {k/9.f,p/9.f};
        }
        // Four rotated samples plus a soft central exposure.
        auto a=tap(x-blur,y-.35f*blur), b=tap(x+blur,y+.35f*blur);
        auto c=tap(x+.35f*blur,y-blur), d=tap(x-.35f*blur,y+blur);
        auto e=tap(x,y);
        return {(a.ink+b.ink+c.ink+d.ink+e.ink)*.2f,
                (a.fibre+b.fibre+c.fibre+d.fibre+e.fibre)*.2f};
    }
    float mark(float u,float v) const {
        float x=2*u, y=2*v;
        if(!note || x<1 || x>w-3 || y<1 || y>h-3) return 0;
        int i=int(x),j=int(y);
        auto a=note+j*w+i,b=a+w;
        return mix(mix(a[0],a[1],x-i),mix(b[0],b[1],x-i),y-j)/255;
    }
};
static inline float grain(unsigned i) {
    i=(i^(i>>16))*0x7feb352dU;
    i=(i^(i>>15))*0x846ca68bU;
    return float(i>>16)/65535.f-.5f;
}
extern "C"
#ifdef _WIN32
__declspec(dllexport)
#endif
void expose(Byte *rgb,int width,int height,const Byte *tex,const Byte *note,
            int frame,const float *camera,int jobs) {
    const bool title=note!=nullptr;
    const float t=frame/60.f;
    const Plate paper={tex,note,title?6400:8320,3200};
    const float settle=title?0.f:1.f-smooth(.04f,1.58f,t);
    const float jolt=title?0.f:std::exp(-sq((t-.95f)*4.f));
    const float atX=camera[0]-50*settle+7*jolt, atY=camera[1]-27*settle+3*jolt;
    const float scale=1.f/(camera[2]+.036f*settle);
    const float roll=(camera[3]-1.26f*settle)*.0174532925f;
    const float co=cosf(roll)*scale, si=sinf(roll)*scale;
    const float curl=camera[4],travel=camera[5],dx=camera[6]*.46f;
    const float factor=1920.f/width;
    const float fold=1270.f - 403.f*curl - 2080.f*smooth(11.59f,11.995f,t);
    const float offx=title?1600.f:1260.f;
    const float aWord=smooth(2.09f,2.57f,t);
    const float sonnetWord=smooth(1.78f,2.40f,t);
    const float forWord=smooth(1.18f,2.12f,t);
    const float formula=smooth(1.65f,2.64f,t);
    const float print=smooth(1.95f,3.29f,t);
    const float tip=smooth(2.73f,3.66f,t);
    const float diffuse=smooth(1.12f,3.42f,t);
    const float pencil[2]={smooth(2.54f,3.42f,t),smooth(8.48f,9.36f,t)};
    const float upper = smooth(1.8f,6.9f,t);
    const float lower = smooth(2.4f,7.6f,t);
    auto stripe=[&](int low,int high){
        for(int y=low;y<high;y++){
            float fy=(y+.5f)*factor-540.f;
            float ry=fy/540.f;
            Byte *out=rgb+size_t(y)*width*3;
            for(int x=0;x<width;x++,out+=3){
                float fx=(x+.5f)*factor-960.f,rx=fx/960.f;
                float tedge=fold-(fx*.802f+fy*.597f);
                if(!title && tedge<-.25f) {
                    out[0]=22;out[1]=44;out[2]=36;
                    continue;
                }
                float perspective=1.f-ry*(title?.008f:.021f)-rx*.006f;
                float u=atX+(co*fx+si*fy)*perspective;
                float v=atY+(co*fy-si*fx)*perspective;
                float radius=rx*rx+.72f*ry*ry;
                float arc=0.f, crease=0.f, shadow=1.f, light=0.f;
                float spread=.79f;
                if(!title){
                    // Slight cylindrical bow per column and a crease where they meet.
                    float spine=(u-820.f)/49.f;
                    crease=1.f/(1.f+spine*spine);
                    float q=std::clamp((u-(u>820?1640.f:0.f))/820.f,-1.3f,1.3f);
                    float bow=q*q;
                    u+=q*(bow-1.f)*(1.f+4*settle);
                    v+=bow*(5.8f+.015f*fy+10*settle)+2.8f*rx*ry;
                    light+=-5.4f*bow+crease*(spine*20.f-12.f);
                    const float rad=std::clamp((1250.f-fold)*.22f,0.f,135.f);
                    if(curl>0.f&&tedge<rad+270){
                        // Back of a curling leaf, with contact shadow on the front.
                        if(tedge<rad){
                            arc=sat(tedge/rad);
                            const float chord=sqrtf(arc*(2.f-arc));
                            u-=.802f*(rad*chord-tedge);
                            v-=.597f*(rad*chord-tedge);
                            light=mix(-55.f,16.f,chord);
                        }else{
                            float gap=tedge-rad;
                            float g=1.f-smooth(0,200,gap);
                            shadow=1.f-.58f*g*g*curl;
                            v+=g*g*curl*6.f;
                        }
                    }
                    spread+=2.1f*smooth(.52f,1.65f,radius)+.80f*settle;
                }else{
                    spread=.54f+radius*.36f+.24f*scale;
                }
                // Slight undulations of the engraved rules keep the title alive
                // after the lens stops, with the letterforms anchored to paper.
                Point px=paper.sample(offx+u,800+v,spread,dx);
                float k=sat((px.ink-2.f)/245.f);
                float n=grain(unsigned(y*width+x)+unsigned(frame)*31762499U)*2.0f;
                float r,g,b;
                if(!title){
                    // Glancing daylight on paper, moving independently from the letters.
                    float slot=rx+.42f*ry+.44f-.84f*travel-.18f*settle;
                    light+=6.f-9.f*slot*slot-8.f*radius-6.f*ry;
                    light-=14.f*smooth(.32f,1.5f,rx-.46f*ry+settle*.84f);
                    light-=9.f*smooth(.52f,.99f,-rx-.42f*ry-.26f*travel);
                    const float grainPaper=(px.fibre-128.f)*.89f;
                    if(v>75&&v<125&&arc==0.f){
                        const bool right=u>820;
                        float progress=pencil[right];
                        float s=(u-(right?1297.f:77.f))/(right?461.f:441.f);
                        if(s>0 && s<progress){
                            float strength=smooth(0.f,.10f,s)*smooth(1.f,.86f,s);
                            float dist=v-(right?92.f:101.f)+13.f*s*(1.f-s)+2.7f*s
                                      +.56f*sinf(s*13.f)+.32f*sinf(s*24.f)+.025f*grainPaper;
                            float stroke=smooth(2.9f,.35f,abs(dist))*strength;
                            stroke+=.32f*smooth(1.55f,.35f,abs(dist-8*s+2))*strength;
                            k+=stroke*(.72f-.009f*grainPaper);
                            k=sat(k);
                        }
                    }
                    if(arc>0)k*=.072f;
                    float base=(light+grainPaper)*(1-.67f*k);
                    r=(mix(238,28,k)+base)*shadow+n;
                    g=(mix(224,23,k)+base*.97f)*shadow+n;
                    b=(mix(195,18,k)+base*.89f+7.f*ry)*shadow+n;
                }else{
                    // Develop the surrounding report title around the surviving two words.
                    if(v<60.f)k*=u<-577.f?aWord:u<-262.f?sonnetWord:u<-105.f?forWord:1.f;
                    else if(v<227.f)k*=print;
                    else k*=tip;
                    float accent=0;
                    if(v < -145.f || v > 55.f) {
                        float phase=(v<0?upper:lower)-1.f;
                        float h=800+v+phase*38.f*(1.12f-u*u*.00000074f);
                        float lines=(paper.mark(offx+u,h-.50f)+paper.mark(offx+u,h+.50f))*.5f;
                        if(h<655.f) k+=lines*.65f*diffuse*smooth(-.1f,.22f,upper-.32f-.00035f*u);
                        if(h>855.f) k+=lines*.75f*diffuse*smooth(-.1f,.22f,lower-.40f+.00035f*u);
                    } else accent=paper.mark(offx+u,800+v)*formula;
                    float p=((px.fibre-128.f)*.34f-3.f*radius-3.f*ry)*(1-k)+n*.57f;
                    r=mix(mix(249,20,k)+p,207.f,accent);
                    g=mix(mix(245,44,k)+p,67.f,accent);
                    b=mix(mix(231,35,k)+p,32.f,accent);
                }
                out[0]=channel(r);out[1]=channel(g);out[2]=channel(b);
            }
        }
    };
    std::vector<std::thread> pool;
    for(int i=1;i<jobs;++i)pool.emplace_back(stripe,height*i/jobs,height*(i+1)/jobs);
    stripe(0,height/jobs);
    for(auto &th:pool)th.join();
}
