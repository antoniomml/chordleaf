"""Build a local test executable from separate Chordino and Vamp checkouts."""
from pathlib import Path
import subprocess
import sys

folder = Path(sys.argv[1]).resolve()
nnls, sdk = folder/"nnls-chroma", folder/"vamp-plugin-sdk"
# Keep Chordino's built-in dictionary. Omit only the optional user-supplied
# chord.dict loader so this standalone comparison needs no Boost headers.
source = (nnls/"chromamethods.cpp").read_text()
for start, stop in [("    typedef tokenizer", "const char* notenames"),
                    ("    bool hasExternalDictinoary", "vector<float> tempChordDict ="),
                    ("    if (hasExternalDictinoary", "    for (int iType = 0; iType < (int)tempChordNames.size()")]:
    i = source.index(start)
    source = source[:i] + source[source.index(stop, i):]
source = source.replace("chordDictFile.close();", "").replace("nChord = 0;", "int nChord = 0;")
lines = [line for line in source.splitlines() if not line.startswith(("#include <boost/", "using namespace boost;"))]
(folder/"builtin.cpp").write_text("\n".join(lines)+"\n")
subprocess.run(["cc", "-O3", "-c", nnls/"nnls.c", "-o", folder/"nnls.o"], check=True)
subprocess.run(["c++", "-std=c++17", "-O3", "-I", sdk, "-I", nnls,
                Path(__file__).with_name("chordino-eval.cpp"), folder/"builtin.cpp",
                nnls/"NNLSBase.cpp", nnls/"Chordino.cpp", nnls/"viterbi.cpp",
                sdk/"src/vamp-sdk/RealTime.cpp", folder/"nnls.o", "-o", folder/"chordino"], check=True)
