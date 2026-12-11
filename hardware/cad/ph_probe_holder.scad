// T-71: holder for the pH probe with a guard cage around the glass bulb
// (DEV-NFR-08, DEV-NFR-09). The probe snaps into the clips from the front and
// lifts out by hand for cleaning and calibration; the cage stops the bulb
// touching the glass, gravel or decorations.
include <common.scad>

width    = 24;
drop     = 95;                         // strip length below the top of the glue pad
standoff = 14;                         // glass to probe centre
clip_z   = [-drop + 30, -drop + 70];   // clips grip the plastic body, never the bulb
tip_margin = 6;                        // ring ends this far below the bulb tip
// The probe cap rests on the top clip, so the tip sits ph_body_len below its top face.
cage_len = clip_z[0] - (clip_z[1] + clip_h - ph_body_len - tip_margin);
cage_bars = 4;

module ph_probe_holder() {
  glue_pad(width, drop);
  for (z = clip_z) {
    clip_arm(width / 2 - 5, 10, standoff - ph_body_d / 2 - probe_fit - clip_wall + 0.6, z);
    translate([width / 2, pad_t + standoff, z]) c_clip(ph_body_d);
  }
  // part number P4 on the front of the strip between the clips, hidden behind the probe
  translate([width / 2, pad_t - 0.01, (clip_z[0] + clip_h + clip_z[1]) / 2 + 2]) label_front("P4");
  // Guard cage: open bars (water flows freely) ending in a ring below the bulb.
  ri = ph_body_d / 2 + probe_fit + 2;    // 2 mm air gap around the bulb
  cz = clip_z[0];
  translate([width / 2, pad_t + standoff, cz - cage_len]) {
    difference() {
      cylinder(r = ri + 2, h = 3);
      translate([0, 0, -1]) cylinder(r = ri - 2.5, h = 5);   // open bottom so the bulb can be rinsed
      translate([-(ph_body_d + 1) / 2, 0, -1]) cube([ph_body_d + 1, ri + 3, 5]);   // open front: the probe goes in sideways
    }
    for (i = [0 : cage_bars - 1]) {
      a = 180 + i * 360 / cage_bars + 45;   // bars at 225/315/45/135 deg leave the front open to insert the probe
      if (a % 360 != 45 && a % 360 != 135)
        rotate([0, 0, a]) translate([ri, -1.5, 0]) cube([2, 3, cage_len + 1]);
    }
    // back spine ties the cage to the glued strip
    translate([-5, -standoff, 0]) cube([10, standoff - ri + 0.5, cage_len + 1]);
  }
}

echo(str("pH cage length = ", cage_len, " mm"));
// Printed upside down (top edge of the glue pad on the bed). Use a brim; turn on
// supports for the guard ring only.
if (print_orientation) rotate([180, 0, 0]) ph_probe_holder(); else ph_probe_holder();
