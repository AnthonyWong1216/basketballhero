# Third-party assets

`assets/player-data.js` bundles modified data from two sources:

* [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data): base mesh, `asian-male-young` morph, default skeleton and skin weights. The asset files are CC0 1.0 Universal; see [the included license](assets/MAKEHUMAN-CC0.md). Modified by morphing the mesh and reducing the skeleton and weights for browser playback.
* CMU Graphics Lab Motion Capture Database, BVH conversion by Bruce Hahne: clips `06_02`, `06_06`, `06_08`, `06_13` and `124_05`. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217. See the [BVH distribution's usage notice](https://github.com/una-dinosauria/cmu-mocap/blob/master/READMEFIRST.txt). Motion samples were downsampled and retargeted. The dribble uses the capture data; the current jump shot uses authored poses rather than the bundled `124_05` clip.

`tools/build_assets.py` regenerates the bundle from the source files. No reference photographs are included in the public repo.

The current authored shot uses [Jr. NBA's shooting tutorial](https://jr.nba.com/shooting/) as a form reference. [NBA 2K8 coverage](https://www.ign.com/articles/2007/10/02/nba-2k8-review) and a local reference screenshot are presentation references only. No NBA 2K game models, animations, or textures, and no LeBron James model, animation, or video are distributed in this project.