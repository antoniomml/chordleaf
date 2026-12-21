# Acordes complejos y calibración local

[Continuación con inversiones, suspendidos y análisis de regresiones](audio-voicing.es.md)

Los cuatro juegos de pesos están en `experiments/audio/models/complex`. El editor sigue usando su detector híbrido, la segunda escucha y la recuperación de huecos. Los experimentos de progresiones, fusión y acordes complejos quedan fuera de la aplicación publicada.

## Banco y medidas

Cada intervalo representa una armonía continua. Se unen etiquetas adyacentes equivalentes, se excluyen silencios y se guardan por separado la fundamental, las notas del acorde y el intervalo del bajo. Los bajos de Winterreise se leen del CSV original en notación absoluta. Los de McGill y GuitarSet son relativos. Un bajo distinto de la fundamental puede ser una inversión o una nota ajena al acorde.

| Fuente               | Grabaciones | Intervalos | Material                                                |
| -------------------- | ----------: | ---------: | ------------------------------------------------------- |
| McGill Billboard     |         738 |     74.186 | Medidas musicales y anotaciones, sin audio comercial    |
| GuitarSet            |         177 |      2.124 | Guitarra con anotaciones de interpretación              |
| Schubert Winterreise |          48 |      4.248 | Dos interpretaciones de cada una de 24 obras            |
| Total                |         963 |     80.558 | Las interpretaciones y las obras son unidades distintas |

Los 81 fragmentos provisionales del [ensayo de fusión](audio-fusion.es.md) se mantienen aparte. El banco amplía las referencias aprovechando fuentes ya preparadas. No se han anotado de oído 80.558 fragmentos nuevos.

## Red y prueba de transferencia

McGill conserva la separación previa por artista y título, con 604 pistas de entrenamiento, 62 de desarrollo y 72 de evaluación. Se descartó la pista 974 de entrenamiento por intervalos invertidos. La red recibe ocho perfiles de doce notas en coordenadas relativas, incluidas las medidas de bajo y registro superior en varias ventanas y las salidas de la [red temporal](audio-progressions.es.md). Aprende 26 tipos y 12 posiciones de bajo. Se selecciona por aciertos completos en desarrollo entre 18 épocas. Se entrenan dos versiones, normal y con mayor peso en clases escasas. No se pasan límites anotados durante la inferencia.

En los 66.620 instantes evaluables de las 72 pistas reservadas, exigir notas, fundamental y bajo da 40,69 % para la red temporal, 45,13 % para la nueva y 43,31 % para la ponderada. La referencia temporal solo emite tríadas en posición fundamental. Los suspendidos siguen por debajo del 4 % con bajo correcto. Los dos modelos JS coincidieron con PyTorch en los 66.620 instantes. No se debe trasladar este porcentaje al producto.

Para aproximar la entrada con el navegador se usaron el espectro y la salida de bajo de LV-Chordia. La sustitución directa rindió peor que el híbrido. La red de calibración ligera aprende a ajustar tipo y bajo sin cambiar la fundamental ni los tiempos. La versión conjunta añade las dos redes McGill. Los pesos finales se ajustan tras evaluar. La tabla estima la capa nueva mediante cinco particiones por composición, con todas las versiones de la misma base juntas. Se entrena en originales de guitarra, piano y bases AAM, sin las mezclas con canto ni las versiones separadas. Los modelos anteriores ya conocían parte de este banco. Los intérpretes pueden repetirse entre composiciones.

| Material                                          |  Híbrido | Calibración ligera | Conjunta |
| ------------------------------------------------- | -------: | -----------------: | -------: |
| 724 condiciones                                   | 65,955 % |           67,879 % | 67,681 % |
| Las mismas, exigiendo bajo                        | 57,552 % |           59,493 % | 59,355 % |
| Guitarra y piano, 225 grabaciones                 | 59,269 % |           61,440 % | 61,260 % |
| Séptimas en estas grabaciones                     | 51,323 % |           56,974 % | 55,323 % |
| Suspendidos en estas grabaciones                  | 14,074 % |           14,074 % | 14,074 % |
| Bajo distinto de la fundamental, exigiendo bajo   |  7,439 % |            8,834 % |  7,950 % |
| 81 pasajes provisionales, solo fundamental y modo | 89,494 % |           89,494 % | 89,494 % |

Salvo indicación, la métrica es tiempo con fundamental y conjunto de notas correctos, sin evaluar el bajo. Separar el bajo al interpretar las etiquetas cambia la referencia frente al experimento anterior. Mejoran 146 condiciones, empeoran 33 y empatan 545. Las 724 condiciones no son canciones independientes. La implementación JS ligera coincidió en 20.038 decisiones con la de Python. El tiempo de cálculo local de la capa fue de unos 2,2 ms por entrada en Node, sin la inferencia anterior.

## Reproducción

Con Python 3.13 y las dependencias de `experiments/audio/requirements-complex.txt`, el siguiente comando permite recalibrar a partir del paquete numérico opcional. Los archivos de artifacts son locales y están excluidos de Git.

```sh
python experiments/audio/calibrate-complex.py artifacts/recheck artifacts/portable/features.npz
```

Para reconstruir desde las fuentes, seguir los ensayos de [progresiones](audio-progressions.es.md) y [fusión](audio-fusion.es.md) hasta obtener tracks.json, los 856 casos, las 37 carpetas abiertas y features.json. Se necesitan los pesos y dependencias de esas fases. Para volver a entrenar solo McGill se puede sustituir la primera orden Python por `python experiments/audio/restore-complex.py artifacts/portable/passages.tsv "$C"` con un directorio de salida nuevo. En ese caso detenerse tras verify-complex.py.

```sh
C=artifacts/complex
B=artifacts/bands
F=artifacts/fusion
D=artifacts/second
python experiments/audio/complex_bank.py "$B" "$D/run/sources.json" "$D/swd.zip" "$C"
python experiments/audio/prepare-complex.py "$B" "$C"
python experiments/audio/train-complex.py "$C"
python experiments/audio/train-complex.py "$C" --test
python experiments/audio/train-complex.py "$C" --balanced
python experiments/audio/train-complex.py "$C" --balanced --test
python experiments/audio/verify-complex.py "$C"
node experiments/audio/replay-complex.mjs "$C" "$F/features.json"
python experiments/audio/score-complex.py "$C" "$F/features.json"
python experiments/audio/calibrate-complex.py "$C" "$F/features.json" --bundle
node experiments/audio/verify-adapter.mjs "$C" "$F/features.json"
```

## Procedencia

- [McGill Billboard Project](https://ddmal.ca/research/The_McGill_Billboard_Project_%28Chord_Analysis_Dataset%29/), John Ashley Burgoyne, Jonathan Wild e Ichiro Fujinaga, CC0. Medidas Chordino 2.0 y anotaciones 2.0.1.
- [GuitarSet](https://zenodo.org/records/3371780), Qingyang Xi y colaboradores, CC BY 4.0.
- [Schubert Winterreise Dataset 2.0](https://zenodo.org/records/5139893), Christof Weiß y colaboradores, CC BY 3.0.
- [AAM](https://zenodo.org/records/5794629), Fabian Ostermann e Igor Vatolkin, y [Vocadito](https://zenodo.org/records/5578807), Rachel Bittner y colaboradores, CC BY 4.0. Se prepararon mezclas experimentales y perfiles derivados. Véanse también los [créditos de los modelos](../public/licenses/browser-audio.txt).
