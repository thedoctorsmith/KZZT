# KZZT UI sounds, synthesized from scratch (no samples).
# Usage: cd apps/web/public/sounds && python3 ../../../../scripts/synth-sounds.py
# then encode each .wav to .mp3, e.g. ffmpeg -i x.wav -map_metadata -1 -q:a 4 x.mp3
import math, random, struct, wave, sys
SR = 44100
def tone(f0, dur, f1=None, amp=0.5, attack=0.004, decay=None, harm=((1,1),(2,.25),(3,.08))):
    f1 = f1 or f0; n = int(SR*dur); out=[0.0]*n; ph=0.0; decay = decay or dur/4
    for i in range(n):
        t=i/SR; f=f0*(f1/f0)**(t/dur); ph+=2*math.pi*f/SR
        env=min(1,t/attack)*math.exp(-t/decay)
        out[i]=amp*env*sum(a*math.sin(k*ph) for k,a in harm)
    return out
def mix(total, *parts):
    buf=[0.0]*int(SR*total)
    for start,sig in parts:
        o=int(SR*start)
        for i,v in enumerate(sig):
            if o+i<len(buf): buf[o+i]+=v
    return buf
def save(name, buf, peak=0.7):
    m=max(abs(v) for v in buf) or 1; fade=int(SR*.01)
    for i in range(fade): buf[-1-i]*=i/fade
    with wave.open(name,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h',int(v/m*peak*32767)) for v in buf))
random.seed(7)
save('enter_server.wav', mix(0.9,(0,tone(659,.5,decay=.12)),(.09,tone(880,.5,decay=.14)),(.18,tone(1319,.6,decay=.2))))
save('leave_server.wav', mix(0.75,(0,tone(1319,.4,decay=.1)),(.09,tone(880,.4,decay=.12)),(.18,tone(587,.5,decay=.18))))
save('new_message.wav', mix(0.3,(0,tone(1047,.12,decay=.04)),(.08,tone(1568,.18,decay=.06))))
save('share_screen.wav', mix(0.6,(0,tone(420,.32,1260,decay=.25,harm=((1,1),(2,.15)))),(.3,tone(1568,.25,decay=.07))))
save('stop_sharing_screen.wav', mix(0.6,(0,tone(1260,.32,420,decay=.25,harm=((1,1),(2,.15)))),(.3,tone(392,.25,decay=.08))))
save('actions.wav', mix(0.12,(0,tone(1400,.08,900,decay=.015,harm=((1,1),(3,.2))))), peak=.55)
save('update.wav', mix(0.9,(0,tone(523,.4,decay=.12)),(.12,tone(659,.4,decay=.12)),(.24,tone(784,.6,decay=.22)),(.24,tone(1047,.6,amp=.2,decay=.22))))
# Update in progress: soft looping pad, 8 s (whole number of cycles of every partial and of the pulse)
n=SR*8; pad=[]
for i in range(n):
    t=i/SR; pulse=.55+.45*math.sin(2*math.pi*t*0.5-math.pi/2)
    pad.append(pulse*(math.sin(2*math.pi*110*t)+.5*math.sin(2*math.pi*165*t)+.25*math.sin(2*math.pi*220*t)+.12*math.sin(2*math.pi*330*t)))
with wave.open('updating.wav','wb') as w:
    m=max(abs(v) for v in pad); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes(b''.join(struct.pack('<h',int(v/m*.5*32767)) for v in pad))
# Mechanical key: filtered noise click + small low thump
click=[]; prev=0.0
for i in range(int(SR*.05)):
    t=i/SR; x=random.uniform(-1,1); hp=x-prev; prev=x
    click.append(hp*math.exp(-t/.004))
save('keyboard.wav', mix(0.12,(0,click),(0.002,tone(180,.06,120,amp=.6,decay=.012,harm=((1,1),)))), peak=.6)
