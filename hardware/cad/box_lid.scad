// T-72: box lid, the face you see from the room. The LCD 16x2 is screwed to four
// posts behind a window; tongues reach down into the power and pH slots so the
// box is closed around the cables. Three M3 screws hold it to the base.
include <box_layout.scad>

lid_clear = 0.3;   // gap between a tongue and its slot

module rounded_rect(size, r, h) {
  hull() for (x = [r, size[0] - r], y = [r, size[1] - r]) translate([x, y, 0]) cylinder(r = r, h = h);
}

// Modelled as installed: the lid's inner face is z = 0 and it grows toward +z
// (the room); tongues and posts reach down to -z into the box.
module box_lid() {
  w = box_wall;
  lcd_c = [w + lcd_pos[0] + lcd_pcb[0] / 2, w + lcd_pos[1] + lcd_pcb[1] / 2];
  difference() {
    rounded_rect(box_size, box_r, box_lid_t);
    // LCD window, chamfered toward the room so the display reads at an angle
    translate([lcd_c[0], lcd_c[1], -0.01])
      hull() {
        translate([0, 0, 0.005]) cube([lcd_view[0], lcd_view[1], 0.01], center = true);
        translate([0, 0, box_lid_t + 0.02]) cube([lcd_view[0] + 2 * box_lid_t, lcd_view[1] + 2 * box_lid_t, 0.01], center = true);
      }
    // part number P2 and the arrow matching the base, sunk 0.6 mm into the inside
    // face below the LCD (sunk, not raised: the perfboard's Dupont plugs sit just
    // under this spot); mirrored so it reads from inside the box
    translate([w + 40, w + 14, -0.01]) {
      translate([-8, 0, 0]) label_text("P2", 9, label_depth + 0.01, mirrored = true);
      translate([13, 0, 0]) align_arrow(h = label_depth + 0.01);
    }
    // countersunk M3 screws into the base bosses
    for (b = bosses) translate([w + b[0], w + b[1], -0.01]) {
      cylinder(d = m3_clear, h = box_lid_t + 1);
      translate([0, 0, box_lid_t - 1.7]) cylinder(d1 = m3_clear, d2 = 6.4, h = 1.71);
    }
  }
  // LCD posts: the bezel front rests against the lid
  for (dx = [-1, 1], dy = [-1, 1]) translate([lcd_c[0] + dx * lcd_holes[0] / 2, lcd_c[1] + dy * lcd_holes[1] / 2, -lcd_bezel_h])
    difference() { cylinder(d = 6, h = lcd_bezel_h + 0.01); translate([0, 0, -0.01]) cylinder(d = m3_pilot, h = lcd_bezel_h - 0.6); }
  // tongue that closes the USB slot down to the top of the plug (only if the
  // plug does not already fill the slot to the top)
  usb_top = usb_z + usb_plug[1] / 2 + 0.3;
  if (inner_depth - usb_top > 0.6) translate([box_size[0] - w + lid_clear / 2 - 0.01, w + usb_y - usb_plug[0] / 2 - 0.4 + lid_clear, -(inner_depth - usb_top)])
    cube([w - lid_clear, usb_plug[0] + 0.8 - 2 * lid_clear, inner_depth - usb_top + 0.01]);
  // tongue that closes the BNC slot down to the top of the BNC sleeve
  bnc_top = bnc_z + bnc_d / 2;
  difference() {
    translate([box_size[0] - w + lid_clear / 2 - 0.01, w + bnc_y - bnc_d / 2 + lid_clear, -(inner_depth - bnc_z)])
      cube([w - lid_clear, bnc_d - 2 * lid_clear, inner_depth - bnc_z + 0.01]);
    translate([box_size[0] - w - 1, w + bnc_y, -(inner_depth - bnc_z)]) rotate([0, 90, 0]) cylinder(d = bnc_d + 0.6, h = w + 2);
  }
}

// Printed face down (the side you see on the bed), posts and tongues pointing up.
if (print_orientation) translate([0, box_size[1], box_lid_t]) rotate([180, 0, 0]) box_lid(); else box_lid();
