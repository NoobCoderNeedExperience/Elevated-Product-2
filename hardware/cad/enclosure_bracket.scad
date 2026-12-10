// T-72: shelf that hangs on the tank glass and carries the bought IP65 box
// above the waterline (DEV-NFR-08). The box is screwed to the shelf through its
// floor with M4 screws, rubber washers and a dab of silicone to keep it IP65.
include <common.scad>

shelf_t   = 5;
shelf     = [box_out[1] + 6, box_out[0] * 0.6];   // supports the box under its centre
in_leg    = 30;      // inner leg length (inside the tank)
out_leg   = 55;      // long outer leg spreads the load on the outside glass
rib_t     = 5;

module enclosure_bracket() {
  w = shelf[0];
  difference() {
    union() {
      rim_hook(w, in_leg, out_leg);
      // shelf sticks out on the outside of the tank, level with the top of the hook
      translate([0, -glass_t - glass_gap - hook_wall - shelf[1], hook_top_clear]) cube([w, shelf[1], shelf_t]);
      // two triangular ribs under the shelf, braced against the outer leg
      for (x = [8, w - 8 - rib_t])
        translate([x, -glass_t - glass_gap - hook_wall, hook_top_clear])
          rotate([0, 90, 0]) linear_extrude(rib_t)
            polygon([[0, 0], [0, -shelf[1] + 6], [out_leg - 6, 0]]);
    }
    // M4 holes on the box screw pattern, centred on the shelf
    c = [w / 2, -glass_t - glass_gap - hook_wall - shelf[1] / 2];
    for (sx = [-1, 1], sy = [-1, 1])
      translate([c[0] + sx * box_screw_pitch[1] / 2, c[1] + sy * min(box_screw_pitch[0], shelf[1] - 14) / 2, -1])
        cylinder(d = m4_clear, h = 20);
  }
}

// Printed upside down: shelf flat on the bed, ribs and hook pointing up.
if (print_orientation) translate([0, 0, max(shelf_t, hook_wall) + hook_top_clear]) rotate([180, 0, 0]) enclosure_bracket(); else enclosure_bracket();
