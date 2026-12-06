# Physics Stage 4 — Specification References

The configuration files separate manufacturer-published facts from estimated simulation tuning values.

## Ferrari LaFerrari

- [Ferrari prospectus — LaFerrari](https://cdn.ferrari.com/cms/network/media/pdf/ferrari_prospectus_-_final_version_-_14.3.2016.pdf#page=51): identifies the V12, 800 hp output, rear-wheel-drive layout and 963 hp combined hybrid output.
- [Ferrari NV prospectus — transmission technology](https://cdn.ferrari.com/cms/network/media/pdf/ferrari_prospectus_-_final_version_-_14.3.2016.pdf#page=65): describes Ferrari’s seven-shift double-clutch gearbox architecture. The LaFerrari-specific public materials identify its DCT but do not publish the individual gear ratios used in this project.
- [Ferrari NV prospectus — hybrid technology](https://www.stellantis.com/content/dam/stellantis-corporate/archives/fca/past-corporate-transactions/ferrari-separation/Prospectus.pdf#page=139): documents the LaFerrari 120 kW electric power unit and 2.3 kWh battery.
- [Magneti Marelli LaFerrari HY-KERS technical press release](https://www.marelli.com/content/dam/marelli/news/documents/archive-press-room/2013/Magneti%20Marelli%20supplies%20electric%20engines%20for%20the%20LaFerrari.pdf): describes the 6.3-litre naturally aspirated V12, 800 hp combustion output, 120 kW hybrid power and energy recovery.
- [LaFerrari launch technical specification](https://www.prnewswire.com/news-releases/the-laferrari-unveiled-at-geneva-195229671.html): states 6,262 cc, 800 CV, 9,250 rpm maximum engine speed and 120 kW electric motor output.

## Porsche 911 GT3 R (992)

- [Porsche Racing — 911 GT3 R (2026)](https://racing.porsche.com/cars/911-gt3-r-2026): documents the 4,194 cm³ flat-six, approximately 416 kW / 565 hp, six-speed sequential dog-type transmission and rear-wheel drive.
- [Porsche Newsroom — 2026 GT3 R technical data](https://newsroom.porsche.com/dam/jcr%3A3b5e8287-01fb-481f-9d5c-2add88364f30/250808e_Technical%20Data%20911%20GT3%20R26.pdf): documents the 4,194 cc rear-mounted boxer engine, 9,250 rpm maximum, approximately 416 kW output and transmission details.

## Calibration note

Manufacturer sources do not publish the complete ratio tables, final-drive ratios, full torque curves or the rotating inertias required for this simulation. These are marked as `estimated` in the car-specific configuration files and must not be interpreted as OEM factory data.
