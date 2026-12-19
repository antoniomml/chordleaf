"""Download only pinned public model assets into ignored local research storage."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import urllib.request
import json

ROOT = Path('artifacts/browser-audio/models')
MODELS = {
 'demucs': ('VannethYann/htdemucs-onnx', '81b5a756ea443481d504e0aa7d17626578e53bd1', ['htdemucs.onnx']),
 'separation': ('csukuangfj/sherpa-onnx-spleeter-2stems', '7001ba316a615cacddb3f9ef3ec416661a277e26', ['vocals.onnx', 'accompaniment.onnx']),
 'whisper': ('onnx-community/whisper-base_timestamped', '608c49e61301901684bc36cac8f74b95ff6b5a8e', [
   'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
   'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']),
 'whisper-small': ('onnx-community/whisper-small_timestamped', '65caa70f294b46e1c33ff820aae6b16d048ab818', [
   'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
   'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']),
 'whisper-turbo': ('onnx-community/whisper-large-v3-turbo_timestamped', 'b3f77bf9a8c4d5ea3415827033d1ffea7955fd9a', [
   'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
   'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']),
 'qwen': ('jiangzhuo9357/Qwen3-ASR-0.6B-ONNX', '4a01b95fafe2c9e3af77e33c18bbb7de349c62f6', [
   'encoder.fp16.onnx','decoder_init.q4f16.onnx','decoder_step.q4f16.onnx',
   'decoder_weights.q4f16.data','embed_tokens.int8.bin','embed_scales.f32.bin',
   'prompt_config.json','mel_filters.json','config.json','tokenizer.json','tokenizer_config.json']),
 'aligner': ('valoomba/Qwen3-ForcedAligner-0.6B-ONNX','261c9ed100c1b18a4a1fbc488e05625dc9a4ae5c', [
   'onnx/model_q4.onnx','config.json','preprocessor_config.json','tokenizer.json','tokenizer_config.json']),
}

def download(task):
 name, repo, revision, filename = task
 dest = ROOT / name / filename
 dest.parent.mkdir(parents=True, exist_ok=True)
 if dest.exists(): return
 url = f'https://huggingface.co/{repo}/resolve/{revision}/{filename}'
 temp = dest.with_suffix(dest.suffix+'.partial')
 with urllib.request.urlopen(url, timeout=120) as source, temp.open('wb') as target:
  while chunk := source.read(1024*1024): target.write(chunk)
 temp.rename(dest)
 print(name, filename, dest.stat().st_size, flush=True)

if __name__ == '__main__':
 parser = argparse.ArgumentParser(description=__doc__)
 parser.add_argument('--models', nargs='+', choices=sorted(MODELS), default=list(MODELS))
 selected = parser.parse_args().models
 tasks = [(name, repo, revision, filename) for name, (repo, revision, files) in MODELS.items()
          if name in selected for filename in files]
 with ThreadPoolExecutor(max_workers=3) as executor:
  list(executor.map(download, tasks))
