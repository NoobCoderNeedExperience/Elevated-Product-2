// T-74: small clip glued to the glass that keeps the probe cables tidy on their
// way to the box. Glue it on dry glass (outside the tank, or inside above the water).
include <common.scad>

width = 12;
pad_h = 22;
tail_h = 10;            // strip continues below the loops: room for the part number P5
loops = [6.5, 6.5];     // ASSUMED cable outer diameters: DS18B20 lead ~4 mm, pH BNC lead ~5-6 mm

module cable_clip() {
  difference() {
    translate([0, 0, -pad_h - tail_h]) cube([width, pad_t, pad_h + tail_h]);
    for (z = [-pad_h - tail_h + 5 : 5 : -4]) translate([-1, -0.01, z]) cube([width + 2, groove, 1.2]);
  }
  // part number P5 on the front of the tail, below the cables
  translate([width / 2, pad_t - 0.01, -pad_h - tail_h / 2]) label_front("P5", 6);
  for (i = [0 : len(loops) - 1]) {
    d = loops[i];
    // cables run vertically (along Z) beside each other
    translate([width / 2, pad_t + d / 2 + 1.2 + i * (d + 3.2), -pad_h])
      difference() {
        cylinder(r = d / 2 + 1.8, h = pad_h);
        translate([0, 0, -1]) cylinder(r = d / 2, h = pad_h + 2);
        translate([d * 0.15, -d * 0.35, -1]) cube([d / 2 + 3, d * 0.7, pad_h + 2]);   // slot to press the cable in
      }
  }
}

// Printed standing on its end so the loops are round layers that flex.
if (print_orientation) translate([0, 0, pad_h + tail_h]) cable_clip(); else cable_clip();
