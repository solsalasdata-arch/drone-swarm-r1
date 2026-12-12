### Salta microcentro, vector map

**© OpenStreetMap contributors, ODbL**. See [OpenStreetMap copyright](https://www.openstreetmap.org/copyright).
The OSM derived databases are [salta-osm.json](salta-osm.json) and
[salta-blocks.json](salta-blocks.json), under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
It is derived from the [Geofabrik Argentina extract, 2026-12-11](https://download.geofabrik.de/south-america/argentina/argentina-261211.osm.pbf).
To regenerate it, install `osmium` in an environment for offline exports and run
`python export_salta_osm.py argentina-261211.osm.pbf --source https://download.geofabrik.de/south-america/argentina/argentina-261211.osm.pbf`
from the repository root. Provider attribution for the separate photogrammetry mode is unchanged.

[salta-overture.json](salta-overture.json) is an adapted subset of
[Overture Maps Buildings](https://docs.overturemaps.org/attribution/#buildings),
release **2026-11-18.0**, distributed here under ODbL 1.0. Provenance in this
subset: **© OpenStreetMap contributors** (ODbL), [Microsoft Global ML Building
Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) (ODbL in Overture;
the original Microsoft release uses [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)),
and [Google Open Buildings](https://sites.research.google/open-buildings/)
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) at source).
Footprints were filtered, projected to local coordinates, simplified and rounded.
The fallback building volumes are estimates derived from street blocks, not
individual surveyed footprints. To reproduce both files, install `osmium`,
`duckdb` (with `httpfs`) and `shapely`, regenerate `salta-osm.json` as above,
then run `python export_salta_overture.py` (or `--blocks-only` without network).

# CC0 assets

The 1K textures and HDR environment below are from Poly Haven, released under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).
See [Poly Haven's license terms](https://polyhaven.com/license).

- [Brick Wall 001](https://polyhaven.com/a/brick_wall_001)
- [Concrete Wall 001](https://polyhaven.com/a/concrete_wall_001)
- [White Plaster 02](https://polyhaven.com/a/white_plaster_02), 1K color, normal and roughness maps for Salta.
- [Asphalt 02](https://polyhaven.com/a/asphalt_02)
- [Concrete Pavement](https://polyhaven.com/a/concrete_pavement)
- [Roof Tiles 14](https://polyhaven.com/a/roof_tiles_14)
- [Sunset Fairway](https://polyhaven.com/a/sunset_fairway)
- [Street Lamp 01](https://polyhaven.com/a/street_lamp_01), glTF with 1K texture maps
- [Car Kit 3.1](https://kenney.nl/assets/car-kit) by Kenney: sedan, taxi and van,
  from the [archived kit](https://github.com/Arslan12216775/kenney_car-kit).
  See the included [CC0 license notice](car-kit/License.txt).

The quadcopters, birds, rooftop equipment and fallback street props are
generated in code.

Metrópolis andina uses original procedural architecture and CC0 surface
textures. Its skyline uses a resampled elevation map centered on Plaza 9 de
Julio (Salta), from [AWS Open Data Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
(Tilezen/Mapzen; SRTM terrain data courtesy of the U.S. Geological Survey;
[source attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)).
The elevation map is visually compressed to fit the scene and does not
determine routes or obstacles.

Salta real uses live Photorealistic 3D Tiles from Google Maps Platform, with
the unmodified Google Maps attribution logo from the
[official attribution assets](https://developers.google.com/maps/documentation/tile/policies#logo).
Tile copyright notices are displayed per view. The tiles are not vendored.
Views using Cesium ion also show the [official Cesium ion logo](https://cesium.com/press/)
under its [content attribution guidelines](https://cesium.com/learn/ion/content-usage-and-attribution-guide/#the-cesium-ion-logo).

### Metrópolis andina: Tevy models (CC0 1.0)

The GLBs in `models/` are pinned to version 1 of the following
[Tevy catalog](https://tevy.dev/models) assets. Each model page links the
[CC0 1.0 dedication](https://creativecommons.org/publicdomain/zero/1.0/)
and the versioned source downloads.

| Use | Models |
| --- | --- |
| Buildings | [Adobe House](https://tevy.dev/models/adobe-house), [Apartment Block](https://tevy.dev/models/apartment-block), [Pencil Building](https://tevy.dev/models/pencil-building), [Office Tower](https://tevy.dev/models/office-tower), [Village Church](https://tevy.dev/models/village-church) |
| Street furniture | [City Street Lamp](https://tevy.dev/models/city-street-lamp), [Concrete Utility Pole](https://tevy.dev/models/concrete-utility-pole) (pole only), [AC Unit on Ground Blocks](https://tevy.dev/models/ac-unit-on-ground-blocks), [Black Steel Street Bollard](https://tevy.dev/models/black-steel-street-bollard), [Bus Stop](https://tevy.dev/models/bus-stop), [Newsstand Kiosk](https://tevy.dev/models/newsstand-kiosk) |
| Vehicles and trees | [City Taxi](https://tevy.dev/models/city-taxi), [Non-Step City Bus](https://tevy.dev/models/non-step-city-bus), [Family Sedan](https://tevy.dev/models/family-sedan), [Plane Tree](https://tevy.dev/models/plane-tree) |
| Existing simulated aircraft and birds | [Quad Rotor Recon Drone](https://tevy.dev/models/quad-rotor-recon-drone), [Hooded Crow](https://tevy.dev/models/hooded-crow) |
