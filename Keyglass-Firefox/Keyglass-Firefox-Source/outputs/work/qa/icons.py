from pathlib import Path
import struct,zlib,math
out=Path('outputs/Keyglass')
def rgba(x,y):
    if math.hypot(max(0,abs(x-0.5)-.27),max(0,abs(y-.5)-.27))>.23: return (0,0,0,0)
    a,b=abs(x-.5),abs(y-.5)
    bracket=(a<.318 and b<.318 and (a>.256 or b>.256) and (a>.139 and b>.139))
    diamond=(.091<abs(x-.5)+abs(y-.5)<.185)
    return (211,242,130,255) if bracket or diamond else (24,55,44,255)
def chunk(k,b):return struct.pack('>I',len(b))+k+b+struct.pack('>I',zlib.crc32(k+b))
for n in [16,48,128]:
    img=bytearray()
    for y in range(n):
        img.append(0)
        for x in range(n):
            samples=[rgba((x+(i+.5)/4)/n,(y+(j+.5)/4)/n) for i in range(4) for j in range(4)]
            img.extend(round(sum(s[k] for s in samples)/16) for k in range(4))
    (out/f'icon{n}.png').write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',n,n,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(img))+chunk(b'IEND',b''))
