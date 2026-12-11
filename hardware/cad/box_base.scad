// T-73: box base. Its floor is glued to the OUTSIDE of the tank glass; the ESP32,
// the pH board, the level shifter and the resistors sit inside. Cables leave
// through the right-hand wall (power, pH) and the bottom wall (DS18B20).
// The lid (box_lid.scad) carries the LCD and closes the cable slots with tongues.
include <box_layout.scad>

module rounded_rect(size, r, h) {
  hull() for (x = [r, size[0] - r], y = [r, size[1] - r]) translate([x, y, 0]) cylinder(r = r, h = h);
}

module boss() {
  difference() {
    cylinder(d = boss_d, h = inner_depth);
    translate([0, 0, 2]) cylinder(d = m3_pilot, h = inner_depth);
  }
}

module standoff(h, od = 6) {
  difference() { cylinder(d = od, h = h); translate([0, 0, 0.6]) cylinder(d = m3_pilot, h = h); }
}

module box_base() {
  w = box_wall;
  difference() {
    rounded_rect(box_size, box_r, box_floor + inner_depth);
    translate([w, w, box_floor]) rounded_rect(inner, box_r - w, inner_depth + 1);
    // shallow grooves on the glue face (outside of the floor) key the glue
    for (x = [15 : 10 : box_size[0] - 15]) translate([x, 6, -0.01]) cube([1.2, box_size[1] - 12, groove]);
    // right wall: USB power slot (open to the top; a lid tongue closes it)
    translate([box_size[0] - w - 1, w + usb_y - usb_plug[0] / 2 - 0.4, box_floor + usb_z - usb_plug[1] / 2 - 0.3])
      cube([w + 2, usb_plug[0] + 0.8, inner_depth]);
    // right wall: BNC slot with a round bottom
    translate([box_size[0] - w - 1, w + bnc_y, box_floor + bnc_z]) rotate([0, 90, 0]) cylinder(d = bnc_d, h = w + 2);
    translate([box_size[0] - w - 1, w + bnc_y - bnc_d / 2, box_floor + bnc_z]) cube([w + 2, bnc_d, inner_depth]);
    // bottom wall: DS18B20 lead
    translate([w + ds18_x, w + 1, box_floor + ds18_z]) rotate([90, 0, 0]) cylinder(d = ds18_cable_d + 0.6, h = w + 2);
  }
  translate([w, w, box_floor - 0.01]) {
    for (b = bosses) translate(b) boss();
    // ESP32: two end ledges; the board rests on them with its pins pointing down
    // between them, slides against the right wall and is held by foam tape.
    for (x = [esp_pos[0], esp_pos[0] + esp32_pcb[0] - 4]) translate([x, esp_pos[1] + 4.5, 0]) cube([4, esp32_pcb[1] - 9, esp_ledge_h]);
    translate([esp_pos[0] - 1.5, esp_pos[1] + 4.5, 0]) cube([1.5, esp32_pcb[1] - 9, esp_ledge_h + 2]);   // stop on the left end
    // pH board standoffs
    translate([ph_pos[0] + (ph_board[0] - ph_board_holes[0]) / 2, ph_pos[1] + (ph_board[1] - ph_board_holes[1]) / 2, 0])
      for (x = [0, ph_board_holes[0]], y = [0, ph_board_holes[1]]) translate([x, y, 0]) standoff(ph_standoff_h);
    // part number P1 and an arrow to the USB/BNC wall, raised on the inside floor
    // under the LCD (the LCD hangs from the lid about 2 mm above the floor)
    translate([lcd_pos[0] + lcd_pcb[0] / 2, lcd_pos[1] + lcd_pcb[1] / 2, 0]) {
      translate([-8, 0, 0]) label_text("P1", 10, label_depth + 0.01);
      translate([14, 0, 0]) align_arrow(h = label_depth + 0.01);
    }
    // zip-tie bridge next to the DS18B20 hole (strain relief)
    translate([ds18_x - 5, 4, 0]) difference() {
      cube([10, 4, 4]);
      translate([-1, 1, -0.01]) cube([12, 2, 2.5]);
    }
  }
}

box_base();   // printed as modelled: glue face (floor) on the bed, no supports
