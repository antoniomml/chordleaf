# Segunda escucha local y banco de audio

La importación web vuelve a analizar el centro de los acordes marcados para revisión. Combina el espectro de la señal, las predicciones de Wave y las repeticiones de cada acorde. El clasificador tiene 27 pesos y un sesgo. Funciona dentro del navegador, sin otra descarga de modelos, subida de audio ni separación adicional.

Solo puede sustituir por una tríada mayor o menor que ya aparece al menos dos veces. Conserva acordes repetidos, inversiones y séptimas dominantes con apoyo acústico. Cuando hay poca diferencia, propone una alternativa para revisar. Al sustituir mantiene los tiempos y ofrece el acorde original como primera alternativa del tramo. No transcribe letra ni rellena silencios. La recuperación de huecos es un paso independiente posterior.

## Acordes

Porcentaje de tiempo anotado con fundamental y conjunto de notas correctos, sin evaluar inversión ni silencio. Se comparan los mismos intervalos antes y después del segundo pase, sobre predicciones guardadas tras el refinamiento espectral. Cada fotograma dura 512/22050 segundos. Las columnas de cambios indican cuántos tramos ganaron, empataron o perdieron tiempo correcto.

| Material                               | Pruebas |   Antes | Después | Mejor / igual / peor |
| -------------------------------------- | ------: | ------: | ------: | -------------------: |
| Guitarra de micrófono                  |     153 | 60,91 % | 60,91 % |            0 / 1 / 0 |
| Misma guitarra con canto añadido       |     153 | 53,33 % | 53,38 % |            1 / 0 / 0 |
| Mismas mezclas con dos separadores     |     306 | 57,86 % | 57,86 % |            0 / 1 / 0 |
| Acompañamiento artificial              |      32 | 88,55 % | 88,93 % |           11 / 0 / 0 |
| Mismo acompañamiento con canto añadido |      32 | 84,14 % | 84,75 % |           16 / 2 / 0 |
| Piano y voz grabados juntos            |      48 | 58,34 % | 58,45 % |            4 / 1 / 0 |
| Total ponderado por tiempo             |     724 | 65,06 % | 65,22 % |           32 / 5 / 0 |

Mejoraron 27 pruebas y empataron 697. Coste adicional medio de 9,1 ms en Node, 35,8 ms en piano y voz. La medida incluye cálculo de rasgos y decisión, excluye lectura, inferencia previa, letra y exportación. No estima el tiempo total en móvil.

- [GuitarSet](https://zenodo.org/records/3371780), [AAM](https://zenodo.org/records/5794629) y [Vocadito](https://zenodo.org/records/5578807) aportan material CC BY 4.0. Las mezclas controladas de canto y acompañamiento pueden diferir en tonalidad y ritmo. Se reutilizan voces y bases. Los casos miden condiciones de audio y no son canciones independientes.
- [Schubert Winterreise Dataset 2.0](https://zenodo.org/records/5139893), Christof Weiß y colaboradores, CC BY 3.0. Se compararon las dos interpretaciones publicadas HU33 y SC06 de cada una de las 24 obras completas. Es un solo ciclo, con armonías anotadas que pueden diferir de las notas tocadas.
- La regresión logística se ajustó con 1879 candidatos de 24 grabaciones de guitarra en cuatro condiciones y 18 bases AAM con y sin canto. Se excluyeron esas 132 pruebas al puntuar. Ninguna grabación de Winterreise intervino en el ajuste de pesos. La primera política de sustitución mejoró 8 tramos y empeoró 9 en Winterreise. Tras ver esos resultados se endureció la regla. La comparación final es exploratoria. Falta validación a ciegas con bandas y canciones en español.

## Letra

[Jam-ALT](https://huggingface.co/datasets/jamendolyrics/jam-alt) aporta 13 cortes de unos 30 segundos desde la primera línea, 12 distintos respecto al manifiesto previo. Se filtraron grabaciones CC BY y CC BY-SA. Cada manifiesto local identifica autor, pista, licencia, revisión y huella. No se distribuyen letras ni grabaciones.

Chromium en CPU, detección automática de idioma, mezcla original, sin separación. Tasa de error por palabra igual a sustituciones, inserciones y omisiones divididas por palabras de referencia. Menos es mejor.

| Idioma  | Cortes | Palabras | Whisper Base | Whisper Small |
| ------- | -----: | -------: | -----------: | ------------: |
| Español |      3 |      149 |      26,17 % |       28,19 % |
| Inglés  |      3 |      142 |      30,28 % |       19,72 % |
| Francés |      5 |      296 |      57,77 % |       31,42 % |
| Alemán  |      2 |      103 |      72,82 % |       18,45 % |
| Total   |     13 |      690 |      47,54 % |       26,38 % |

Small tardó unos 232 segundos de análisis acumulado frente a 83 de Base con carga concurrente. La comparación mide dos modelos existentes. Tres fragmentos en español son insuficientes para cambiar la opción predeterminada.

## Repetir desde la raíz

Usar Node 24, dependencias del proyecto y Python 3.11 o posterior con numpy, scipy, soundfile, mir_eval, onnxruntime y scikit-learn. Preparar los pesos web del [ensayo de reconocimiento](audio-recognition.es.md). Solo la preparación de archivos públicos requiere red. Conservar todo el material en artifacts, excluido de Git.

```sh
D=artifacts/second
mkdir -p "$D"
curl -fL https://zenodo.org/records/5139893/files/Schubert_Winterreise_Dataset_v2-0.zip -o "$D/swd.zip"
python3 experiments/audio/prepare-winterreise.py "$D/swd.zip" "$D/songs"
python3 experiments/audio/prepare-second.py "$D/run" "$D/songs"
python3 experiments/audio/score-second.py "$D/run"
```

En una instalación limpia se obtienen las 48 pruebas de piano y voz. Para las 724 hacen falta también las cachés previas de [comparación de modelos](audio-model-comparison.es.md) y [análisis por ventanas](audio-window-study.es.md). El preparador lee fine.json en artifacts/vocal y artifacts/neural/aam, con señales de guitarra en artifacts/compare26/cache. Comprobar que se indican 856 entradas antes de excluir entrenamiento. Para reproducir los pesos ejecutar `python3 experiments/audio/train-second.py "$D/run"` con esas cachés. El resultado queda en model.json sin reemplazar el modelo de la aplicación. Usar directorios nuevos al cambiar los pesos de primera pasada.

Para letra, preparar Whisper Base y Small según el ensayo web, instalar Chromium de Playwright y servir la compilación local en el puerto indicado.

```sh
D=artifacts/second
python3 experiments/audio/prepare-open-lyrics.py "$D/jam"
export CHORDLEAF_URL=http://127.0.0.1:5196
for model in whisper whisper-small; do
  CHORDLEAF_SEPARATE=0 CHORDLEAF_VOICE_MODEL="$model" CHORDLEAF_RESULT_PATH="$D/$model.json" \
    python3 experiments/audio/benchmark-web-lyrics.py "$D/jam/manifest.json"
done
```
