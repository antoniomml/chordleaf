"""Compare full and windowed LV-Chordia inference on local audio caches."""
from pathlib import Path
import runpy, subprocess, sys, json, time, tempfile
import numpy as np
import onnxruntime as ort

base = runpy.run_path(str(Path(__file__).with_name("benchmark-web-guitarset.py")))
root, manifest, bridge = (base[k] for k in ("ROOT","MANIFEST","BRIDGE"))
options=ort.SessionOptions()
options.intra_op_num_threads=2
front,*nets=[ort.InferenceSession(str(root/(name+".onnx")),options) for name in ["cqt"]+["net-"+str(i) for i in range(5)]]
bank=np.fromfile(root/"tuning-kernels.f32",dtype="<f4").reshape(21,-1)
def evaluate(path,work):
    src=path/"audio.f32" if path.is_dir() else path
    audio=np.fromfile(src,dtype="<f4")
    audio.tofile(work/"audio.f32")
    duration=len(audio)/22050
    tuning=float(subprocess.check_output(["node",bridge,"tune",work]))
    def frontend(offset):
        kernel=bank[int(np.clip(np.floor((offset+.5)/.05+.5),0,20))]
        shape=manifest["kernelShape"]
        n=int(np.prod(shape))
        return front.run(None,dict(audio=audio[None,:],real=kernel[:n].reshape(shape),imag=kernel[n:2*n].reshape(shape),lengths=kernel[2*n:]))[0]
    cqt=frontend(tuning)
    truth=json.loads((path/"result.json").read_text())["events"] if path.is_dir() else []
    def predict(window):
        pieces=[]
        for i in range(0,cqt.shape[1],window):
            lo=max(0,i-128)
            hi=min(cqt.shape[1],i+window+128)
            outputs=[net.run(manifest["heads"],{"cqt":cqt[:,lo:hi]}) for net in nets]
            pieces.append([sum(x/5 for x in group).reshape(-1,w)[i-lo:i-lo+window] for group,w in zip(zip(*outputs),manifest["sizes"])])
        return [np.concatenate(group) for group in zip(*pieces)]
    results={}
    for mode,window in [("full",cqt.shape[1]),("window",832),("fixed",cqt.shape[1])]:
        if mode=="fixed":
            cqt=frontend(0)
        start=time.perf_counter()
        heads=predict(window)
        elapsed=time.perf_counter()-start
        np.concatenate([h.flatten() for h in heads]).tofile(work/"heads.f32")
        chords=json.loads(subprocess.check_output(["node",bridge,"decode",work,str(duration),"web"]))
        results[mode]=dict(seconds=elapsed,counts=dict(base["score"](truth,chords,duration)),chords=chords)
    return results

if __name__=="__main__":
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for i,source in enumerate(sys.argv[2:], 1):
            result=evaluate(Path(source),Path(tmp))
            (out/f"{i}.json").write_text(json.dumps(result))
            print(i,[(k,round(v["seconds"],2),v["counts"].get("correct"),len(v["chords"])) for k,v in result.items()],flush=True)
