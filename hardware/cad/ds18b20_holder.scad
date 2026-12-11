// T-70: holder for the waterproof DS18B20 probe (DEV-NFR-08, DEV-NFR-09).
// Glued to the inside of the tank glass (pad above the waterline); the probe
// snaps into two C-clips and pulls out by hand.
include <common.scad>

width     = 18;
drop      = 70;   // strip length below the top of the glue pad
standoff  = 10;   // distance from glass to probe centre: keeps the probe out of the glass's cold/warm layer
clip_z    = [-drop + 8, -drop + 40];   // two clips, 32 mm apart

module ds18b20_holder() {
  glue_pad(width, drop);
  for (z = clip_z) {
    // arm from the glued strip to the clip
    clip_arm(width / 2 - 4, 8, standoff - ds18_d / 2 - probe_fit - clip_wall + 0.6, z);
    translate([width / 2, pad_t + standoff, z]) c_clip(ds18_d);
  }
  // part number P3 on the front of the strip between the clips, hidden behind the probe
  translate([width / 2, pad_t - 0.01, (clip_z[0] + clip_h + clip_z[1]) / 2 + 2]) label_front("P3");
  // cable guide at the top keeps the lead away from the glue joint
  translate([width / 2, pad_t + standoff, -4]) difference() {
    cylinder(r = 4.5, h = 4);
    translate([0, 0, -1]) cylinder(r = 2.6, h = 6);
    translate([-1.8, 0, -1]) cube([3.6, 6, 6]);
  }
  translate([width / 2 - 4, pad_t - 0.01, -4]) cube([8, standoff - 4.5 + 0.6, 4]);
}

// Printed upside down: the top edge of the glue pad is on the bed, so the C-clip
// rings are built in round layers and flex without splitting. Use a brim.
if (print_orientation) rotate([180, 0, 0]) ds18b20_holder(); else ds18b20_holder();
