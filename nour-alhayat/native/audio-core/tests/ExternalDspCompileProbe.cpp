#include <cstddef>
#include <vector>

#if !defined(NOUR_EXTERNAL_DSP_ROOT)
#error "NOUR_EXTERNAL_DSP_ROOT must be set for the external DSP probe"
#endif

#include "signalsmith-stretch.h"
#include "FFTConvolver.h"

int main() {
  signalsmith::stretch::SignalsmithStretch<float> stretch(7);
  stretch.configure(2, 2048, 512, true);
  stretch.setTransposeSemitones(0.0f);

  std::vector<float> impulse(512, 0.0f);
  impulse[0] = 1.0f;
  fftconvolver::FFTConvolver convolver;
  if (!convolver.init(128, impulse.data(), impulse.size())) return 1;
  std::vector<float> input(128, 0.0f), output(128, 0.0f);
  convolver.process(input.data(), output.data(), input.size());
  return 0;
}
