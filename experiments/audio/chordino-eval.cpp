// Isolated evaluation host. Compile only with the GPL Chordino sources.
// stdin: centered Hann-window FFTs in interleaved float32, 44100 Hz.
#include "Chordino.h"
#include <iostream>
#include <vector>

int main() {
    Chordino model(44100);
    model.setParameter("usehartesyntax", 1);
    const int size = 16384, hop = 2048;
    if (!model.initialise(1, hop, size)) return 1;
    model.getOutputDescriptors();
    std::vector<float> data(size + 2);
    const float *input = data.data();
    long position = 0;
    while (std::cin.read(reinterpret_cast<char *>(data.data()), data.size() * sizeof(float))) {
        model.process(&input, Vamp::RealTime::frame2RealTime(position, 44100));
        position += hop;
    }
    if (!position || std::cin.gcount()) return 2;
    auto outputs = model.getRemainingFeatures();
    for (auto &e : outputs.at(0))
        std::cout << e.timestamp.sec + e.timestamp.nsec * 1e-9 << " " << e.label << "\n";
}
