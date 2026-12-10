// Elevated Smart Aquarium: shared parameters for all printed parts.
// Every dimension marked ASSUMED must be checked with calipers before printing
// (see README.md). All sizes are in millimetres.

$fn = 64;
print_orientation = true;   // false shows the part as installed (used for preview pictures)

// --- Tank -------------------------------------------------------------------
glass_t      = 6;     // ASSUMED: glass thickness of a 60-90 L tank (5-8 mm common)
glass_gap    = 0.8;   // extra clearance so the hook slides on without force
hook_wall    = 4;     // wall thickness of every rim hook
hook_out_len = 22;    // how far the outer leg reaches down outside the glass
hook_top_clear = 0;   // raise if the tank has a plastic rim frame on top of the glass

// --- Probes -----------------------------------------------------------------
ds18_d       = 6.0;   // ASSUMED: stainless sleeve of the waterproof DS18B20
ph_body_d    = 12.0;  // ASSUMED: body of the E-201-C style pH probe (BNC cable)
ph_body_len  = 105;   // ASSUMED: plastic body length below the cap
probe_fit    = 0.35;  // radial clearance; the clip squeezes the probe lightly
clip_wall    = 2.4;   // C-clip ring wall: thin enough to flex in PLA/PETG
clip_open    = 0.78;  // opening width as a fraction of the probe diameter
clip_h       = 10;    // height of each C-clip ring

// --- Enclosure (bought, not printed) ----------------------------------------
box_out      = [158, 90, 60];   // ASSUMED: IP65 ABS box with clear lid, outside size
box_in       = [150, 82];       // ASSUMED: usable inner floor
box_in_depth = 52;              // ASSUMED: floor to lid seal, inside
box_screw_pitch = [80, 50];     // ASSUMED: holes drilled through the box floor for the bracket (M4)

// --- Electronics footprints -------------------------------------------------
lcd_holes    = [75, 31];   // LCD1602 module, standard M3 hole pitch
lcd_pcb      = [80, 36];
lcd_stack_h  = 21;         // PCB + glass + I2C backpack behind it
esp32_pcb    = [55.0, 28.5];  // ASSUMED: ESP32 DevKitC (30-pin boards are ~51 x 28)
ph_board_holes = [37, 26];    // ASSUMED: PH-4502C style board M3 pitch (measure!)
buck_holes   = [30, 16];      // ASSUMED: MP1584/LM2596 small buck module diagonal pitch

// --- Hardware ----------------------------------------------------------------
m3_clear   = 3.3;
m3_pilot   = 2.6;   // for M3 self-tapping into PLA
m4_clear   = 4.4;

module rounded_box(size, r = 2) {
  // Box with rounded vertical edges.
  hull() for (x = [r, size[0] - r], y = [r, size[1] - r]) translate([x, y, 0]) cylinder(r = r, h = size[2]);
}

// Inverted U that hangs on the top edge of the glass. Origin: inner face of the
// glass at the top edge; +Y points into the tank, -Y outside, Z up.
module rim_hook(width, inner_len, out_len = hook_out_len, t = glass_t) {
  gap = t + glass_gap;
  // top bridge
  translate([0, -gap - hook_wall, hook_top_clear]) cube([width, gap + 2 * hook_wall, hook_wall]);
  // outer leg with a small inward bump that snaps under nothing but adds grip
  translate([0, -gap - hook_wall, hook_top_clear - out_len]) cube([width, hook_wall, out_len]);
  translate([0, -gap - 0.01, hook_top_clear - out_len + 3]) rotate([0, 90, 0]) cylinder(r = 0.6, h = width, $fn = 16);
  // inner leg
  translate([0, 0, hook_top_clear - inner_len]) cube([width, hook_wall, inner_len + hook_wall]);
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

// Arm from the inner leg (at y = hook_wall) out to a clip, with a 45-degree
// gusset above it. Parts print upside down, so the gusset is what holds the arm
// up while printing and stiffens it in the water.
module clip_arm(x0, w, len, z, h = clip_h) {
  translate([x0, hook_wall - 0.01, z]) cube([w, len, h]);
  translate([x0, hook_wall - 0.01, z + h - 0.01])
    rotate([90, 0, 90]) linear_extrude(w) polygon([[0, 0], [len, 0], [0, len]]);
}
