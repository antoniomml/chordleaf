# Reconocimiento de progresiones completas

El modelo nuevo está entrenado y se ejecuta en Python y JavaScript. Sigue en `experiments/audio`. El editor conserva su detector híbrido y no descarga pesos adicionales.

## Qué aprende

Se parte de las medidas de las doce notas y de las puntuaciones de la red pequeña de Chordleaf. Cada 232 ms se examinan unos 700 ms de sonido. Cinco capas temporales combinan posiciones anteriores y posteriores a distancias de 1, 4, 16, 64 y 256 pasos. La red también calcula un resumen de toda la canción. Se comparten los pesos entre las doce tonalidades para que una transposición desplace la fundamental sin cambiar el tipo de acorde.

La red necesita la canción completa. Puede aprovechar repeticiones y contexto a distintas escalas. No recibe límites de acordes, compases ni estribillos anotados y no identifica explícitamente secciones. Tiene 4770 parámetros entrenables y propone 24 clases, doce mayores y doce menores. Los pesos exportados ocupan unos 63 kB en JSON.

## Canciones de bandas y solistas

El [McGill Billboard Project](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/) ofrece medidas de grabaciones comerciales y anotaciones de especialistas bajo CC0. Referencia de John Ashley Burgoyne, Jonathan Wild e Ichiro Fujinaga, _An Expert Ground Truth Set for Audio Chord Recognition and Music Analysis_, ISMIR 2011. El proyecto no proporciona esas grabaciones para reproducirlas.

Se usó la partición de la red anterior. Tras eliminar duplicados quedaron 605 canciones para entrenar, 62 para seleccionar la mejor de 12 épocas y 72 para evaluar. Los títulos o créditos de artista iguales tras normalizar se agrupan antes de dividir. Pueden escapar alias o colaboraciones. La partición de evaluación es conocida por experimentos anteriores. No se usó para ajustar estos pesos. Entre sus 46 créditos figuran Queen, Duran Duran, Bill Withers, Graham Nash y Stevie Wonder.

| Prueba sobre las mismas 72 canciones          | Acierto |
| --------------------------------------------- | ------: |
| Red anterior con ventana y perfil global      | 63,65 % |
| Red temporal con la secuencia completa        | 68,17 % |
| Misma red temporal al desordenar las ventanas | 53,55 % |

Se evaluaron 58.412 de 71.737 instantes con fundamental, tercera inequívoca y quinta justa. Se ignoran bajo, inversiones y extensiones. La cifra no mide acordes completos ni la importación final. Se pasó de 37.179 a 39.822 aciertos. Mejoran 56 canciones, empeoran 14 y empatan 2. El control desordenado mantiene cada ventana asociada con su referencia y muestra la influencia del orden. No equivale a entrenar otra red sin contexto. La exportación JavaScript coincidió con PyTorch en todas las decisiones de las 72 canciones.

## Transferencia al audio del navegador

Se reutilizó el [banco de segunda escucha](audio-second-listen.es.md). Se compararon las dos redes individuales con el espectro del navegador y el resultado híbrido tras la segunda escucha, antes de recuperar huecos. Se aplicó la misma reducción a mayor o menor, con un voto cada 232 ms. Una predicción sin tercera o quinta representable no se considera un acierto. Los valores no son comparables con la métrica de acordes completos.

| Material                         | Casos | Red anterior | Red temporal | Híbrido actual |
| -------------------------------- | ----: | -----------: | -----------: | -------------: |
| Guitarra                         |   153 |      75,73 % |      79,26 % |        85,40 % |
| Misma guitarra con canto añadido |   153 |      64,38 % |      70,34 % |        83,30 % |
| Bases artificiales               |    32 |      78,69 % |      78,69 % |        91,83 % |
| Mismas bases con canto añadido   |    32 |      66,07 % |      68,54 % |        89,32 % |
| Piano y voz reales               |    48 |      68,27 % |      70,99 % |        74,87 % |

También se evaluaron las 306 variantes de guitarra con separación. Las 724 condiciones reutilizan grabaciones. El análisis se hizo con predicciones guardadas y código de inferencia local. No se repitió la separación ni Whisper.

Se probó reordenar dos sugerencias disponibles en acordes dudosos. Se ajustó una regresión con los 89 casos de desarrollo en que una de ellas coincidía durante más de la mitad del tramo anotado. En 2250 tramos evaluables, la primera sugerencia acertaba 368 veces inicialmente, 327 con la combinación sin voto temporal y 325 al añadirlo. El acorde principal no está incluido entre esas dos alternativas. Los resultados desaconsejan cambiar el orden de revisión o sustituir el detector híbrido.

## Nuevas grabaciones abiertas

Se analizaron 24 extractos de hasta dos minutos de 13 artistas de [Song Describer](https://zenodo.org/records/10072001) de Ilaria Manco y colaboradores, incluidos STEEP, Löhstana David, Erizo, ProyectoT y The Dada Weatherman. Se procesaron además los 13 archivos completos de [Jam-ALT](https://huggingface.co/datasets/jamendolyrics/jam-alt) usados antes para pruebas breves de letra. Entre ambos grupos suman 94 minutos. Se seleccionaron licencias CC BY o CC BY-SA y se conserva la atribución local. No se distribuye audio ni se entrena con esos archivos.

La red temporal tardó unos 41 ms por archivo en Node, reutilizando el espectro. Se excluyen decodificación, extracción espectral y los otros modelos. Estas canciones permiten comprobar que se procesa el audio. Faltan referencias armónicas independientes para medir aciertos. El siguiente paso es anotar fragmentos de ellas sin ver predicciones, fijar un grupo de artistas de prueba y comparar también los errores en los cambios de acorde.

## Reproducción

Ejecutar desde la raíz con Node 24, dependencias del proyecto y Python 3.13. Se probó con torch 2.14.0, numpy 2.3.3, scipy 1.16.2, scikit-learn 1.9.1, mir_eval 0.8.2, soundfile 0.14.0 y onnxruntime 1.30.0. El primer paso requiere los archivos billboard-2.0-index.csv, billboard-2.0-chordino.tar.xz y billboard-2.0.1-lab.tar.xz del proyecto McGill en artifacts/bands. El preparador comprueba SHA-256. El entrenamiento local no necesita conexión.

```sh
B=artifacts/bands
P=artifacts/progressions
D=artifacts/second
python experiments/audio/prepare-billboard.py "$B"
python experiments/audio/train-progressions.py "$B" "$P"
python experiments/audio/train-progressions.py "$B" "$P" --test
python experiments/audio/verify-progressions.py "$B" "$P"
node --test tests/progressions.test.js
```

El entrenamiento escribe progressions.pt y progressions.json en la carpeta de salida. La verificación compara el punto de control con el JSON de experiments/audio. Para las grabaciones abiertas se necesita conexión solo durante la descarga inicial. El preparador de Song Describer solicita por rangos las entradas elegidas del ZIP público y verifica licencia y CRC.

```sh
python experiments/audio/prepare-bands.py "$P/audio"
python experiments/audio/prepare-open-lyrics.py "$D/jam"
python experiments/audio/prepare-progression-audio.py "$P/clips" "$P/audio/tracks.json" "$D/jam/manifest.json"
node experiments/audio/replay-progressions.mjs "$P/open.json" - "$P/clips"
python experiments/audio/score-progressions.py "$P/open.json"
```

Con las cachés del banco de segunda escucha disponibles, repetir la comparación completa en la misma máquina. La segunda orden utiliza las decisiones guardadas del híbrido. Para cambiar el detector inicial hay que regenerar también las cachés de esa fase.

```sh
node experiments/audio/replay-progressions.mjs "$P/final.json" "$D/run/sources.json" "$P/clips"
python experiments/audio/score-progressions.py "$P/final.json" "$D/run/sources.json"
```
