// Pin map and timing (see hardware/wiring.md). Change here if you wire differently.
#pragma once

// DS18B20 data line (C1), 4.7 kOhm pull-up to 3.3 V.
#define PIN_ONE_WIRE 4

// pH board output after the 4.7k / 6.8k divider (C5). Must be an ADC1 pin:
// ADC2 cannot be used while Wi-Fi is on. GPIO34 is input-only, which is fine.
#define PIN_PH_ADC 34

// I2C to the LCD backpack through the 3.3 V <-> 5 V level shifter (C3).
#define PIN_I2C_SDA 21
#define PIN_I2C_SCL 22

// Common PCF8574 backpack addresses; the firmware tries both.
#define LCD_ADDR_PRIMARY 0x27
#define LCD_ADDR_SECONDARY 0x3F

// Set to 0 if a sensor is not installed: readings then say "missing".
#define TEMP_SENSOR_ENABLED 1
#define PH_SENSOR_ENABLED 1

// NTP servers (DEV-FR-09).
#define NTP_SERVER_1 "pool.ntp.org"
#define NTP_SERVER_2 "time.google.com"
#define NTP_SERVER_3 "vn.pool.ntp.org"

// Task watchdog (DEV-NFR-05): a task that hangs this long resets the board.
#define WATCHDOG_TIMEOUT_S 30
