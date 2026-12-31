"""長笛背景音樂。節奏取自使用者 2026-12-31 哼唱的影片：約 95 BPM，
每小節 16 格中落在 0 2 4 7 8 10 11；旋律是原創。用法：python make_bgm.py（需要 numpy、scipy、ffmpeg）"""
import numpy as np, os, subprocess, sys
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR=44100; BPM=95.5; Q=60/BPM/4; BARS=24; N=int(round(BARS*16*Q*SR)); PAD=SR//2
rng=np.random.default_rng(7); out=np.zeros((N,2))
R=[0,2,4,7,8,10,11]
hz=lambda m:440*2**((m-69)/12)
def flute(m,dur,vel,kind='flute'):
    rel=.09; n=int((dur+rel)*SR); t=np.arange(n)/SR; f=hz(m)
    long=np.clip((t-.18)/.25,0,1); vib=np.sin(2*np.pi*5.1*t+rng.uniform(0,6))*long
    drift=rng.normal(0,.0012)
    ph=2*np.pi*np.cumsum(f*(1+drift+.0045*vib-.012*np.exp(-t/.018)))/SR
    H={'flute':[1,.42,.2,.07,.03,.012],'picc':[1,.22,.08,.02],'alto':[1,.6,.3,.12,.05,.02],'bass':[1,.75,.42,.2,.09,.04]}[kind]
    y=sum(a*np.sin((k+1)*ph+k*.7)*(1+.25*vib*(k>0)) for k,a in enumerate(H) if f*(k+1)<14000)/sum(H)
    att={'flute':.032,'picc':.022,'alto':.04,'bass':.045}[kind]
    env=(1-np.exp(-t/att*2.2))*np.where(t<dur,1,np.exp(-(t-dur)/.028))*(1-.18*np.clip(t/.5,0,1))*(1+.07*vib)
    nz=rng.normal(0,1,n); lo=max(300,f*.9); hi=min(12000,f*3.2)
    air=sosfilt(butter(2,[lo,hi],'band',fs=SR,output='sos'),nz)
    y=y*env+air*env*.022+air*np.exp(-t/.016)*.075      # 氣聲和吐音
    y[-200:]*=np.linspace(1,0,200)
    return y*vel
def put(bar,s,m,length,vel,kind,pan,gate=.86):
    y=flute(m,length*Q*gate,vel*rng.uniform(.93,1.05),kind)
    i=int(round(((bar*16+s)*Q+rng.uniform(-.004,.006))*SR)); idx=np.arange(i,i+len(y))%N
    a=(pan+1)*np.pi/4; np.add.at(out[:,0],idx,y*np.cos(a)); np.add.at(out[:,1],idx,y*np.sin(a))
A=[(R,[81,84,81,79,81,77,72]),(R,[74,77,81,79,77,76,74]),(R,[77,79,82,81,79,77,74]),([0,2,4,7,8,11],[76,79,84,82,79,76]),
   (R,[81,84,81,79,81,77,72]),(R,[74,77,81,84,86,84,81]),(R+[14,15],[82,79,82,81,79,76,72,74,76]),([0,2,4,7,8],[77,81,84,81,77])]
B=[(R,[86,84,82,81,82,86,89]),(R,[88,86,84,82,84,88,84]),(R,[84,81,76,79,81,84,81]),(R,[77,81,86,84,81,77,74]),
   (R,[79,82,86,84,82,79,82]),(R,[84,82,79,76,79,82,84]),(R,[81,84,89,88,84,81,77]),([0,2,4,7,8,10,11,13,14,15],[79,76,79,82,84,79,82,76,79,82])]
C={'F':(53,[69,72,77]),'Dm':(50,[69,74,77]),'Bb':(46,[70,74,77]),'C':(48,[67,72,76]),'Gm':(55,[70,74,79]),'Am':(57,[69,72,76]),'C7':(48,[70,72,76])}
CA=['F','Dm','Bb','C','F','Dm','Gm','F']; CB=['Bb','C','Am','Dm','Gm','C','F','C7']
scale=[p for p in range(48,100) if p%12 in(5,7,9,10,0,2,4)]
third=lambda m:scale[scale.index(m)-2]
for b in range(BARS):
    sec=b//8; mel=(A,B,A)[sec][b%8]; ch=(CA,CB,CA)[sec][b%8]; root,tri=C[ch]
    st,no=mel
    for i,(s,m) in enumerate(zip(st,no)):
        L=(st[i+1] if i+1<len(st) else 16)-s; L=min(L,4 if s!=8 or len(st)>5 else 6)
        acc=1.0 if s in(0,4,8,11) else .82
        put(b,s,m,L,.34*acc,'flute',-.12,.92 if L>2 else .74)
        if sec==2: put(b,s,third(m),L,.17*acc,'alto',.35,.9 if L>2 else .72)
        if sec==1 and s in(4,11): put(b,s,m+12 if m<86 else m,L,.07*acc,'picc',.45)
    for s,m,L in((0,root,3),(4,root+(7 if root<53 else -5),2),(8,root,3),(11,root+(12 if root<50 else 0),3)): put(b,s,m,L,.30,'bass',0,.7)
    for s in(2,6,10,14):
        for k,m in enumerate(tri): put(b,s,m-(12 if sec==1 and k==2 else 0),1.3,.062,'alto',(-.5,.1,.55)[k],.6)
    if b%8==7:
        for k,s in enumerate((12,13,14,15)): put(b,s,[84,86,88,91][k] if sec!=1 else [84,86,88,84][k],1,.09,'picc',.4,.7)
# 小房間殘響，循環接合處用環狀卷積
n=int(1.1*SR); t=np.arange(n)/SR; wet=np.zeros_like(out)
for c in(0,1):
    ir=sosfilt(butter(1,[250,5200],'band',fs=SR,output='sos'),rng.normal(0,1,n))*np.exp(-t/.26); ir/=np.sqrt((ir**2).sum())
    y=fftconvolve(np.concatenate([out[-n:,c],out[:,c]]),ir)[n:n+N]; wet[:,c]=y
mix=out+.2*wet; mix-=mix.mean(0); mix=np.tanh(mix*1.1); mix*=.8/np.abs(mix).max()
full=np.concatenate([mix[-PAD:],mix,mix[:PAD]])          # 前後各多 0.5 秒，mp3 的空白不會影響循環
here=os.path.dirname(os.path.abspath(__file__)); dst=os.path.join(here,'../../assets/music'); tmp=sys.argv[1] if len(sys.argv)>1 else here
wavfile.write(os.path.join(tmp,'bgm.wav'),SR,(full*32767).astype(np.int16))
subprocess.run(['ffmpeg','-v','error','-y','-i',os.path.join(tmp,'bgm.wav'),'-b:a','112k',os.path.join(dst,'bgm.mp3')],check=True)
os.remove(os.path.join(tmp,'bgm.wav'))
print('循環秒數',N/SR,'峰值',np.abs(mix).max().round(3),'RMS',np.sqrt((mix**2).mean()).round(3),'接縫',np.abs(mix[0]-mix[-1]).max().round(4),'檔案',os.path.getsize(os.path.join(dst,'bgm.mp3'))//1024,'KB')
