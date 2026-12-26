"""替 index.html 裡的每個單字做 audio/單字.mp3（edge-tts，en-US-AriaNeural）。

用法：python -m pip install edge-tts，再到這個資料夾的上一層執行 python tools/make_audio.py
已經有的檔案會跳過，中斷後再跑一次就會接著做。全部重做：先刪掉 audio/。
最後會更新 audio/index.json（檔名和內容代碼），sw.js 靠它知道哪些音檔要存到裝置上；只更新清單：加 --list。
加 --refs：另外在 refs/ 做幾個比對用的音檔（檢查同形異音字用，不要放上網站）。
"""
import asyncio, hashlib, json, os, pathlib, sys

VOICE = 'en-US-AriaNeural'
ROOT = pathlib.Path(__file__).resolve().parent.parent
# 單獨唸會有兩種讀音的字：改用同音字當輸入，唸出來才會和卡片的音標一樣
SPELL = {'bow': 'bough'}
REFS = ['kind', 'bow', 'beau', 'bough', 'a present', 'to present', 'an object', 'to object', 'a contest', 'to contest']

def words():
    s = (ROOT / 'index.html').read_text(encoding='utf-8')
    return [l.split('|')[1] for l in s.split('const WORDS=`\n')[1].split('\n`')[0].split('\n')]

def write_list():
    a = sorted((ROOT / 'audio').glob('*.mp3'))
    d = {p.name: hashlib.md5(p.read_bytes()).hexdigest()[:8] for p in a}
    (ROOT / 'audio' / 'index.json').write_text(json.dumps(d, ensure_ascii=False, indent=0) + '\n', encoding='utf-8', newline='\n')
    print(f'audio/ 共 {len(a)} 個檔案，{sum(p.stat().st_size for p in a) / 1e6:.2f} MB')

async def make(text, out):
    import edge_tts
    tmp = out.with_suffix('.part')
    for wait in (2, 5, 15, 30, None):
        try:
            await edge_tts.Communicate(text, VOICE, proxy=os.environ.get('HTTPS_PROXY')).save(str(tmp))
            if tmp.stat().st_size < 2000:
                raise RuntimeError('檔案太小')
            tmp.replace(out)
            return True
        except Exception as e:
            tmp.unlink(missing_ok=True)
            print('  重試' if wait else '  放棄', text, type(e).__name__, e)
            if wait:
                await asyncio.sleep(wait)
    return False

async def main():
    sys.stdout.reconfigure(errors='replace')
    jobs = [(SPELL.get(w, w), ROOT / 'audio' / (w + '.mp3')) for w in words()]
    if '--refs' in sys.argv:
        jobs += [(t, ROOT / 'refs' / (t + '.mp3')) for t in REFS]
    failed = []
    for n, (text, out) in enumerate(jobs, 1):
        out.parent.mkdir(exist_ok=True)
        if out.exists():
            continue
        if not await make(text, out):
            failed.append(out.stem)
        elif n % 20 == 0:
            print(n, '/', len(jobs))
        await asyncio.sleep(0.3)
    write_list()
    if failed:
        sys.exit('沒做成：' + '、'.join(failed))

if '--list' in sys.argv:
    write_list()
else:
    asyncio.run(main())
