// Layout shared by box_base.scad and box_lid.scad. Coordinates are inside the
// box: x along the long side, y up (as installed on the glass), z from the
// floor's inner face toward the lid. Seen from the room (through the lid):
//
//   +-------------------------------------------------+
//   | [ LCD 16x2           ]  o  [ ESP32 DevKit  USB]=|=> power
//   | [                    ]     [               ]    |
//   |                            [ pH board      BNC]=|=> pH probe
//   | o  level shifter, resistors   o    [          ]  |
//   +--------------------------------x-----------------+
//                                    `-> DS18B20 lead
include <common.scad>

inner = [box_size[0] - 2 * box_wall, box_size[1] - 2 * box_wall];

lcd_pos = [1, inner[1] - 1 - lcd_pcb[1]];                       // PCB lower-left corner
esp_pos = [inner[0] - 0.5 - esp32_pcb[0], inner[1] - 1 - esp32_pcb[1]];
ph_pos  = [inner[0] - 1 - ph_board[0], 1];
ph_standoff_h = 3;

// Lid screw bosses: only where no board sits.
boss_d = 6.5;
bosses = [
  [(lcd_pos[0] + lcd_pcb[0] + esp_pos[0]) / 2, inner[1] - boss_d / 2 - 0.5],
  [boss_d / 2 + 0.5, boss_d / 2 + 0.5],
  [ph_pos[0] - boss_d / 2 - 2.5, boss_d / 2 + 0.5],
];

// Openings in the walls
usb_z  = esp_ledge_h + pcb_t + esp32_usb_h;                    // USB port centre
usb_y  = esp_pos[1] + esp32_pcb[1] / 2;
bnc_z  = ph_standoff_h + pcb_t + bnc_axis_h;
bnc_y  = ph_pos[1] + ph_board[1] / 2;                          // ASSUMED: BNC centred on the short edge
ds18_x = bosses[2][0] - boss_d / 2 - 5;                        // bottom wall, left of the pH board
ds18_z = 6;

// Inside depth: the tallest of the three stacks, plus 0.5 mm
inner_depth = max(lcd_stack_h + 1,
                  esp_ledge_h + pcb_t + esp32_top_h,
                  ph_standoff_h + pcb_t + wire_clear) + 0.5;
box_thickness = box_floor + inner_depth + box_lid_t;

assert(lcd_pos[0] + lcd_pcb[0] + boss_d + 1 <= esp_pos[0], "LCD, boss and ESP32 overlap");
assert(ph_pos[1] + ph_board[1] + 2 <= esp_pos[1], "pH board and ESP32 overlap");

echo(str("Box outside: ", box_size[0], " x ", box_size[1], " x ", box_thickness, " mm; inside depth ", inner_depth, " mm"));
