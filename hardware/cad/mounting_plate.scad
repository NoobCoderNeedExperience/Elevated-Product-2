// T-73: plate that sits on the floor of the IP65 box and carries the ESP32,
// the pH board, the buck converter, the level shifter and the LCD. The LCD sits
// on tall standoffs so its face is just under the clear lid.
include <common.scad>

plate_t   = 2.5;
plate     = [box_in[0] - 4, box_in[1] - 4];
lcd_gap_to_lid = 3;                                  // air gap between LCD glass and lid
lcd_post_h = box_in_depth - plate_t - lcd_stack_h - lcd_gap_to_lid;

module standoff(h, hole = m3_pilot, od = 6.5) {
  difference() { cylinder(d = od, h = h); translate([0, 0, 1]) cylinder(d = hole, h = h); }
}

module zip_slots(len_y) {
  for (dy = [-len_y / 2, len_y / 2]) translate([-1.5, dy - 2, -1]) cube([3, 4, plate_t + 2]);
}

module mounting_plate() {
  difference() {
    rounded_box([plate[0], plate[1], plate_t], 4);
    // corner holes to screw/glue the plate to the box bosses (or use 3M VHB tape)
    for (x = [6, plate[0] - 6], y = [6, plate[1] - 6]) translate([x, y, -1]) cylinder(d = m3_clear, h = 5);
    // ESP32 cradle: zip-tie slots either side (most DevKits have no mounting holes)
    translate([18, plate[1] / 2 - 18, 0]) for (x = [0, esp32_pcb[0] - 6]) translate([x, 0, 0]) zip_slots(esp32_pcb[1] + 6);
    // cable pass-through under the LCD
    translate([plate[0] / 2 - 12, plate[1] - 16, -1]) cube([24, 8, plate_t + 2]);
  }
  // ESP32 cradle rails
  translate([15, plate[1] / 2 - 18 - esp32_pcb[1] / 2 - 2, plate_t]) {
    cube([esp32_pcb[0] + 6, 2, 5]);
    translate([0, esp32_pcb[1] + 2, 0]) cube([esp32_pcb[0] + 6, 2, 5]);
  }
  // pH board standoffs
  translate([plate[0] - 18 - ph_board_holes[0], 8, plate_t])
    for (x = [0, ph_board_holes[0]], y = [0, ph_board_holes[1]]) translate([x, y, 0]) standoff(6);
  // buck converter standoffs (diagonal pair)
  translate([plate[0] - 18 - buck_holes[0], plate[1] - 26, plate_t])
    for (p = [[0, 0], buck_holes]) translate([p[0], p[1], 0]) standoff(5);
  // level shifter pad with two zip slots is not needed: it sits on the header wiring
  // LCD posts, centred, tall enough to bring the display up to the lid
  translate([(plate[0] - lcd_holes[0]) / 2, (plate[1] - lcd_holes[1]) / 2, plate_t])
    for (x = [0, lcd_holes[0]], y = [0, lcd_holes[1]]) translate([x, y, 0]) standoff(lcd_post_h, od = 7);
}

echo(str("LCD post height = ", lcd_post_h, " mm"));
mounting_plate();
