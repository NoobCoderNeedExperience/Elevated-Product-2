// T-74: small rim clip that keeps the probe cables tidy on their way to the box.
include <common.scad>

width = 10;
loops = [6.5, 6.5];     // ASSUMED cable outer diameters: DS18B20 lead ~4 mm, pH BNC lead ~5-6 mm

module cable_clip() {
  rim_hook(width, 14);
  for (i = [0 : len(loops) - 1]) {
    d = loops[i];
    translate([0, -glass_t - glass_gap - hook_wall - d / 2 - 1.5 - i * (d + 3.5), hook_wall / 2 + 0.01])
      rotate([0, 90, 0]) difference() {
        cylinder(r = d / 2 + 1.8, h = width);
        translate([0, 0, -1]) cylinder(r = d / 2, h = width + 2);
        translate([-d / 2 - 3, -d * 0.35, -1]) cube([d / 2 + 2, d * 0.7, width + 2]);   // slot to press the cable in
      }
  }
}

if (print_orientation) rotate([0, -90, 0]) cable_clip(); else cable_clip();
