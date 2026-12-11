// Elevated Smart Aquarium: shared parameters for all printed parts.
// Every dimension marked ASSUMED must be checked with calipers before printing
// (see README.md). All sizes are in millimetres.

$fn = 64;
print_orientation = true;   // false shows the part as installed (used for preview pictures)

// --- Glue mounting ----------------------------------------------------------
// Every part is glued to the glass (no rim hooks). The glue face is the plane
// y = 0 for probe holders and cable clips, and the outside of the floor for the box.
pad_t        = 4;     // thickness of the glue pad / vertical strip of each holder
glue_extra_w = 16;    // the glue pad is this much wider than the strip below it
glue_h       = 30;    // height of the glue pad at the top of each holder
groove       = 0.6;   // depth of the shallow grooves that key the glue

// --- Probes -----------------------------------------------------------------
ds18_d       = 6.0;   // ASSUMED: stainless sleeve of the waterproof DS18B20
ph_body_d    = 12.0;  // ASSUMED: body of the E-201-C style pH probe (BNC cable)
ph_body_len  = 105;   // ASSUMED: plastic body length below the cap
probe_fit    = 0.35;  // radial clearance; the clip squeezes the probe lightly
clip_wall    = 2.4;   // C-clip ring wall: thin enough to flex in PLA/PETG
clip_open    = 0.78;  // opening width as a fraction of the probe diameter
clip_h       = 10;    // height of each C-clip ring

// --- Printed box (about the size of an iPhone 17) ---------------------------
// iPhone 17: 149.6 x 71.5 x 7.95 mm. The box keeps that outline; its thickness
// comes from the tallest part inside (see box_base.scad, it is echoed on export).
box_size     = [149.6, 71.5];
box_r        = 9;      // corner radius, phone-like
box_wall     = 2.4;
box_floor    = 2.0;    // this face is glued to the outside of the tank glass
box_lid_t    = 2.5;

// --- Electronics footprints -------------------------------------------------
lcd_pcb      = [80, 36];
lcd_holes    = [75, 31];   // LCD1602 module, standard M3 hole pitch
lcd_bezel_h  = 7.0;        // ASSUMED: PCB front to the front of the metal bezel
lcd_view     = [66, 17];   // window in the lid (visible area is about 64.5 x 16)
lcd_stack_h  = 21;         // ASSUMED: bezel + PCB + I2C backpack behind it
esp32_pcb    = [55.0, 28.5];  // ASSUMED: ESP32 DevKitC 38-pin (30-pin boards are ~51 x 28)
esp32_top_h  = 4.0;        // module shield / USB port above the PCB
esp32_usb_h  = 1.5;        // USB port centre above the PCB top
usb_plug     = [11.5, 8];  // ASSUMED: width x height of the USB cable plug body
ph_board     = [42, 32];   // PH-4502C style board (seller lists 42 x 32 x 20 mm)
ph_board_holes = [37, 26]; // ASSUMED: M3 hole pitch (measure!)
bnc_axis_h   = 6.0;        // ASSUMED: BNC socket axis above the pH board PCB top
bnc_d        = 10.0;       // BNC socket sleeve diameter + clearance
pcb_t        = 1.6;
wire_clear   = 18;         // room above a board for Dupont plugs and a bent wire;
                           // solder wires directly to cut this to ~8 and the box gets thinner
esp_ledge_h  = 16;         // ESP32 sits on two end ledges so Dupont wires fit under its pins
ds18_cable_d = 4.5;        // ASSUMED: DS18B20 lead outer diameter

// --- Hardware ----------------------------------------------------------------
m3_clear   = 3.3;
m3_pilot   = 2.6;   // for M3 self-tapping into PLA

// --- Part numbers ------------------------------------------------------------
// Every printed part carries its number P1..P5, in the order it is used in
// docs/assembly.md, as raised text on a face that is hidden or out of the way
// once assembled (never on a glue face or on the lid's outside):
//   P1 box_base        inside floor, under the LCD, with an arrow to the USB/BNC wall
//   P2 box_lid         inside face, bottom-left, sunk, with the matching arrow
//   P3 ds18b20_holder  front of the strip between the two clips (behind the probe)
//   P4 ph_probe_holder front of the strip between the two clips (behind the probe)
//   P5 cable_clip      front of the short tail below the cable loops
label_font  = "Liberation Sans:style=Bold";
label_size  = 7;     // cap height, mm: 6-10 mm reads well with a 0.4 mm nozzle
label_depth = 0.6;   // raised height: 3 layers at 0.2 mm

// Raised text in the XY plane, centred on the origin, readable from +Z
// (mirrored = readable from -Z).
module label_text(t, size = label_size, h = label_depth, mirrored = false) {
  if (mirrored) mirror([1, 0, 0]) linear_extrude(h) text(t, size = size, font = label_font, halign = "center", valign = "center");
  else linear_extrude(h) text(t, size = size, font = label_font, halign = "center", valign = "center");
}

// Raised text standing on a face whose outward normal is +Y, Z up, readable
// when you look at that face from +Y.
module label_front(t, size = label_size, h = label_depth) {
  rotate([90, 0, 180]) label_text(t, size, h);
}

// Raised arrow in the XY plane pointing to +X; the base and the lid carry the
// same arrow so both point to the wall with the USB and BNC slots.
module align_arrow(len = 9, w = 8, h = label_depth) {
  linear_extrude(h) polygon([[-len / 2, -w / 4], [0, -w / 4], [0, -w / 2], [len / 2, 0], [0, w / 2], [0, w / 4], [-len / 2, w / 4]]);
}

module rounded_box(size, r = 2) {
  // Box with rounded vertical edges.
  hull() for (x = [r, size[0] - r], y = [r, size[1] - r]) translate([x, y, 0]) cylinder(r = r, h = size[2]);
}

// Flat strip glued to the glass (inner face at y = 0, +Y away from the glass),
// from z = 0 (top) down to z = -len, with a wider glue pad at the top.
// Glue the pad ABOVE the waterline on dry glass (see README).
module glue_pad(width, len) {
  difference() {
    union() {
      translate([0, 0, -len]) cube([width, pad_t, len]);
      translate([-glue_extra_w / 2, 0, -glue_h]) cube([width + glue_extra_w, pad_t, glue_h]);
    }
    // shallow grooves on the glue face key the silicone
    for (z = [-glue_h + 5 : 5 : -4]) translate([-glue_extra_w / 2 - 1, -0.01, z]) cube([width + glue_extra_w + 2, groove, 1.2]);
  }
}

// C-shaped clip that holds a round probe; it opens toward +Y.
module c_clip(d, h = clip_h, wall = clip_wall) {
  ri = d / 2 + probe_fit;
  ro = ri + wall;
  open_w = d * clip_open;
  difference() {
    cylinder(r = ro, h = h);
    translate([0, 0, -1]) cylinder(r = ri, h = h + 2);
    translate([-open_w / 2, 0, -1]) cube([open_w, ro + 1, h + 2]);
  }
  // rounded lips make snapping in gentle on the probe sleeve
  for (s = [-1, 1]) {
    a = asin((open_w / 2) / ((ri + ro) / 2));
    translate([s * (ri + ro) / 2 * sin(a), (ri + ro) / 2 * cos(a), 0]) cylinder(r = wall / 2 + 0.2, h = h, $fn = 24);
  }
}

// Arm from the glued strip (at y = pad_t) out to a clip, with a 45-degree
// gusset above it. Parts print upside down, so the gusset is what holds the arm
// up while printing and stiffens it in the water.
module clip_arm(x0, w, len, z, h = clip_h) {
  translate([x0, pad_t - 0.01, z]) cube([w, len, h]);
  translate([x0, pad_t - 0.01, z + h - 0.01])
    rotate([90, 0, 90]) linear_extrude(w) polygon([[0, 0], [len, 0], [0, len]]);
}
