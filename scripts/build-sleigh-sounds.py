"""Build booth cues from The Midnite Wolf's CC0 Sleigh bells.wav (Wikimedia Commons).
Usage: python3 scripts/build-sleigh-sounds.py SOURCE.wav [PREVIEW.wav]
Requires numpy. Each event uses a different recorded stroke, including its rebound.
"""
import hashlib
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
if hashlib.sha256(source.read_bytes()).hexdigest() != '423b6ce37a67d36a595c93c8d6357bd6fc828eb9183ce50327873a316183eae6':
    raise ValueError('Expected Wikimedia Commons Sleigh bells.wav by The Midnite Wolf')
with wave.open(str(source)) as w:
    sr = w.getframerate()
    b = np.frombuffer(w.readframes(w.getnframes()), np.uint8).reshape(-1,3).astype(np.int32)
    raw = ((((b[:,0]+(b[:,1]<<8)+(b[:,2]<<16))<<8)>>8) / 2**23)

RATE = 32000
# Band-limit before resampling and roll off brittle highs for small speakers.
def lowpass(freq, taps):
    n = np.arange(taps)-(taps-1)/2
    h = np.sinc(2*freq/sr*n) * np.hanning(taps)
    return h / h.sum()

raw = np.convolve(raw,lowpass(10500,257)-lowpass(380,257),mode='same')
def empty(seconds): return np.zeros(round(seconds*RATE))
def put(y,x,start,amp=1):
    pos=round(start*RATE)
    x=x[:len(y)-pos]; y[pos:pos+len(x)] += x*amp
def taper(x,attack=.002,release=.045):
    x=x.copy();a,b=round(attack*RATE),round(release*RATE)
    if a:x[:a] *= np.sin(np.linspace(0,np.pi/2,a))**2
    if b:x[-b:] *= np.cos(np.linspace(0,np.pi/2,b))**2
    return x
def hit(start,duration,speed=1):
    n=round(duration*RATE)
    x=np.interp(start*sr+np.arange(n)*sr*speed/RATE,np.arange(len(raw)),raw)
    x=taper(x,release=min(.09,duration*.34))
    return x/max(abs(x))
def chime(hz,length,decay):
    t=np.arange(round(length*RATE))/RATE
    x=sum(level*np.sin(2*np.pi*hz*ratio*t)*np.exp(-t/(decay*tau))
          for ratio,level,tau in [(1,1,1),(2.012,.21,.65),(2.72,.11,.4),(4.1,.065,.28)])
    return taper(x,attack=.004,release=.04)
def finish(y,peak):
    dry=y.copy()
    for delay,amp in [(.024,.075),(.049,.048),(.084,.027),(.129,.017)]: put(y,dry,delay,amp)
    y=taper(y,attack=.001,release=.045)
    return y*peak/max(abs(y))

# A pair of soft strokes approaching, then a more open forward-and-back shake.
a=empty(1.48)
for at,src,dur,speed,amp in [(0,.561,.25,1.03,.34),(.16,3.849,.31,1.04,.49),
                              (.48,4.429,.30,.99,.73),(.68,6.534,.67,1.02,1)]:
    put(a,hit(src,dur,speed),at,amp)
welcome=finish(a,.60)
p=empty(.68);put(p,hit(2.342,.21,1.07),0,.47);put(p,hit(2.945,.40,.99),.14,.8)
prepare=finish(p,.35)
def count(hz,duration,src,strength):
    y=empty(duration)
    put(y,chime(hz,duration-.025,.069),0,.8)
    put(y,hit(src,.12,1.04),.004,.53)
    return finish(y,strength)
three=count(784,.27,1.153,.20);two=count(988,.31,3.844,.21);one=count(1174.66,.36,4.766,.26)
r=empty(1.65)
put(r,hit(4.768,.31,1.02),0,.62);put(r,hit(6.536,.62,1),.19,.78)
# A soft, high answer after the last jingle, with space left for the natural tail.
for at,hz,amp in [(.06,1174.66,.24),(.25,1479.98,.22),(.47,1760,.29)]:
    put(r,chime(hz,.93,.215),at,amp)
ready=finish(r,.46)
def save(path,samples):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    with wave.open(str(path),'wb') as w:
        w.setparams((1,2,RATE,0,'NONE',''));w.writeframes(np.rint(samples*32767).astype('<i2').tobytes())
save(ROOT/'dist/christmas/sleigh-bells.wav',np.concatenate([welcome,prepare,three,two,one,ready]))
if len(sys.argv)>2:
    demo=empty(8.1)
    for at,cue in [(.12,welcome),(2,prepare),(3.1,three),(4.1,two),(5.1,one),(6.1,ready)]:put(demo,cue,at)
    save(sys.argv[2],demo)
