// T-70: holder for the waterproof DS18B20 probe (DEV-NFR-08, DEV-NFR-09).
// Hangs on the tank glass; the probe snaps into two C-clips and pulls out by hand.
include <common.scad>

width     = 18;
drop      = 70;   // how far the inner leg reaches below the top of the glass
standoff  = 10;   // distance from glass to probe centre: keeps the probe out of the glass's cold/warm layer
clip_z    = [-drop + 8, -drop + 40];   // two clips, 32 mm apart

module ds18b20_holder() {
  rim_hook(width, drop);
  for (z = clip_z) {
    // arm from the inner leg to the clip
    clip_arm(width / 2 - 4, 8, standoff - ds18_d / 2 - probe_fit - clip_wall + 0.6, z);
    translate([width / 2, hook_wall + standoff, z]) c_clip(ds18_d);
  }
  // cable notch guide at the top so the lead runs over the rim neatly
  translate([width / 2, hook_wall + standoff, 0]) difference() {
    cylinder(r = 4.5, h = 4);
    translate([0, 0, -1]) cylinder(r = 2.6, h = 6);
    translate([-1.8, 0, -1]) cube([3.6, 6, 6]);
  }
  translate([width / 2 - 4, hook_wall - 0.01, 0]) cube([8, standoff - 4.5 + 0.6, 4]);
}

// Printed upside down: the top of the rim hook is flat on the bed, so the C-clip
// rings are built in round layers and flex without splitting.
if (print_orientation) translate([0, 0, hook_wall + hook_top_clear]) rotate([180, 0, 0]) ds18b20_holder(); else ds18b20_holder();
