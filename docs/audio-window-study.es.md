# Importación local de audio · segundo análisis y tramos dudosos

## Decisión

Mantener el detector combinado y la mezcla original como punto de partida. La siguiente inversión es medir si el desacuerdo entre Chordleaf Wave y el resultado combinado permite localizar antes los errores. El usuario debería poder importar con un botón, revisar unos pocos tramos y generar su PDF.

## Comparación sin datos personales

Se usaron los archivos de audio mono a 22.050 Hz de las mezclas AAM con voces de Vocadito descritas en [reconocimiento de audio](audio-recognition.es.md). Son acompañamientos con instrumentos muestreados y canto superpuesto, sin sincronización musical. No representan producciones comerciales completas. Son datos históricos ya examinados. La prueba es exploratoria.

Se midió el porcentaje de tiempo anotado con acorde en que coinciden fundamental y notas, sin exigir el bajo de la inversión. Cada paso dura 512 muestras. No se puntúan silencios de referencia. El puente de evaluación incluye la revisión espectral y excluye la recuperación experimental de huecos para aislar los efectos del contexto. Las 12 primeras mezclas pasaron de 74,01 % a 74,64 % al analizar por ventanas. En las otras 14 (0037 a 0050, 88.771 instantes) se obtuvo lo siguiente.

| Variante                              |  Acorde | Fundamental | Tiempo anotado sin predicción |
| ------------------------------------- | ------: | ----------: | ----------------------------: |
| Combinado, canción completa           | 88,39 % |     93,14 % |                        1,42 % |
| Combinado, ventanas                   | 87,82 % |     92,99 % |                        1,41 % |
| Combinado, ajuste de afinación a cero | 88,62 % |     93,15 % |                        1,43 % |
| Wave solo                             | 82,27 % |     85,47 % |                        0,03 % |
| Chordwright, configuración original   |  1,52 % |      1,52 % |                       98,45 % |
| Chordwright, umbral 0,18              | 78,15 % |     82,06 % |                        2,74 % |

Las ventanas conservan 832 instantes centrales y hasta 128 adicionales por lado, con una única transformación y decodificación global. Las redes tardaron 34,54 s en conjunto frente a 31,77 s con el audio completo, sin contar transformación, letra ni edición. Hubo 3 mejoras y 11 retrocesos. Anular el ajuste de afinación mejoró 6 canciones, empeoró 5 y empató 3. La diferencia es pequeña y requiere validación independiente antes de cambiar la aplicación.

[Chordwright](https://github.com/benChinnery/chordwright/tree/9b2d213677aa546dd908e2d79d21894abe6df386) declara MIT. Solo se evaluó localmente. Su vocabulario inicial se limita a mayores y menores. El umbral original de 0,29 produjo casi siempre ausencia de acorde. Se exploró 0,18 después de observarlo. Comparar ambos en este mismo banco no estima su generalización. No se añadió código externo al producto.

## Priorizar la revisión

Se comparó la fundamental elegida por Wave solo con la del resultado combinado. Se excluyeron los instantes en que cualquiera se abstuvo. La precisión de la tabla es la del acorde completo del resultado combinado.

| Material                             | Coinciden en la fundamental | Discrepan |
| ------------------------------------ | --------------------------: | --------: |
| 177 interpretaciones de guitarra     |                     67,92 % |   33,97 % |
| Las mismas 177 con canto superpuesto |                     61,17 % |   31,48 % |
| 14 mezclas AAM con canto             |                     93,51 % |   65,59 % |

Wave ya participa en el resultado combinado. Son señales relacionadas. La discrepancia orienta la revisión, pero no identifica automáticamente cuál es el acorde correcto. Las dos filas de guitarra reutilizan análisis guardados con los pesos por partición para el combinado y la red publicada para Wave solo. Hay solapamiento con el desarrollo. Estas cifras no son probabilidades de confianza para el usuario.

## Próximos ensayos

1. Reservar por artista y canción un conjunto de grabaciones de estudio autorizadas, con letra, acordes y tiempos revisados. Separar directos, ruido, locución y desafinación en un banco de estrés. No usar ninguna de esas referencias para elegir parámetros.
2. Comparar el orden de revisión actual con uno que use discrepancia, duración y repeticiones. Medir errores encontrados en las primeras cinco revisiones y minutos hasta obtener un PDF aceptable. Comparar también la cantidad de avisos innecesarios.
3. Ensayar una segunda escucha solo en los tramos conflictivos. Variar el punto de inicio, comprobar si la misma alternativa se repite y conservar la posición original. Medir falsas inserciones en voz hablada y silencios. Evitar sustituir acordes si los resultados se contradicen.
4. Si la segunda escucha aporta señal, entrenar primero un clasificador pequeño de confianza con predicciones fuera de muestra. Medir por separado letras, acordes, alineación y recursos en navegador. No incorporar una descarga adicional sin una reducción reproducible del trabajo de edición.

Para letra, [Jam-ALT](https://huggingface.co/datasets/jamendolyrics/jam-alt) ofrece una referencia multilingüe con español. Revisar qué canciones ya se han usado. [ACE-Step Transcriber](https://huggingface.co/ACE-Music/acestep-transcriber) declara soporte para español y canto, pero su [distribución](https://huggingface.co/ACE-Music/acestep-transcriber/tree/main) ocupa 22,4 GB. [VocalParse](https://huggingface.co/pymaster/VocalParse) es otra referencia de investigación con 1.700 millones de parámetros. Ninguno se ha ejecutado en esta prueba.

## Reproducción local

Desde la raíz, usar el entorno del ensayo GuitarSet y las cachés de la revisión espectral. Para Chordwright, preparar aparte la revisión indicada y definir CW como su directorio raíz. Los ensayos no requieren conexión. Usar un directorio de salida nuevo por conjunto y el mismo orden para todas las variantes. Los resultados incluyen tiempos y etiquetas. No guardar datos personales en Git.

```sh
OUT=artifacts/window-validation
set -- artifacts/vocal/holdout/singing/*
python3 experiments/audio/benchmark-windows.py "$OUT" "$@"
PYTHONPATH="$CW/src" python3 experiments/audio/benchmark-chordwright.py "$OUT/cw" "$@"
CHORD_THRESHOLD=0.18 PYTHONPATH="$CW/src" python3 experiments/audio/benchmark-chordwright.py "$OUT/cw18" "$@"
node experiments/audio/compare-wave-votes.mjs "$OUT" "$@"
python3 experiments/audio/score-windows.py "$OUT" "$@"
python3 experiments/audio/score-wave-agreement.py artifacts/compare26/cache artifacts/vocal
```

Para repetir el primer ensayo, sustituir el conjunto por las pistas 0001 a 0012 de `artifacts/vocal/singing`. El valor de segundos de Wave en las reproducciones de caché no se mide.
