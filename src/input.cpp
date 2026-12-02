#include "input.h"
#include "config.h"

const char* pressEventName(PressEvent e) {
  switch (e) {
    case PressEvent::Short:  return "kratky";
    case PressEvent::Long:   return "dlouhy";
    case PressEvent::Double: return "dvojklik";
    default:                 return "-";
  }
}

// ============================================================
//  Tlačítko
// ============================================================

void Button::begin(uint8_t pin) {
  pin_ = pin;
  pinMode(pin_, INPUT_PULLUP);  // tlačítko spíná proti GND
  rawLast_ = pressed_ = (digitalRead(pin_) == LOW);
  rawChangedAt_ = millis();
}

void Button::configure(bool longEnabled, bool doubleEnabled) {
  longEnabled_ = longEnabled;
  doubleEnabled_ = doubleEnabled;
  waitingSecond_ = false;
  isSecondPress_ = false;
}

PressEvent Button::update() {
  const uint32_t now = millis();
  const bool raw = (digitalRead(pin_) == LOW);

  // 1) Filtr zákmitů: změnu bereme, až když vydrží DEBOUNCE_MS
  if (raw != rawLast_) {
    rawLast_ = raw;
    rawChangedAt_ = now;
  }

  if (raw != pressed_ && now - rawChangedAt_ >= DEBOUNCE_MS) {
    pressed_ = raw;

    if (pressed_) {
      // --- ZMÁČKNUTO ---
      pressedAt_ = now;
      longFired_ = false;
      isSecondPress_ = waitingSecond_;  // čekali jsme na 2. klik? tak je tady
      waitingSecond_ = false;
    } else {
      // --- PUŠTĚNO ---
      if (longFired_) return PressEvent::None;  // dlouhý už se poslal
      if (isSecondPress_) {
        isSecondPress_ = false;
        return PressEvent::Double;
      }
      if (doubleEnabled_) {
        // Možná přijde druhý klik -> chvíli počkáme
        waitingSecond_ = true;
        releasedAt_ = now;
        return PressEvent::None;
      }
      return PressEvent::Short;
    }
  }

  // 2) Dlouhý stisk se pošle hned po LONG_PRESS_MS (nečeká na puštění)
  if (pressed_ && longEnabled_ && !longFired_ && now - pressedAt_ >= LONG_PRESS_MS) {
    longFired_ = true;
    isSecondPress_ = false;
    return PressEvent::Long;
  }

  // 3) Druhý klik nepřišel včas -> byl to obyčejný krátký stisk
  if (waitingSecond_ && !pressed_ && now - releasedAt_ >= DOUBLE_CLICK_MS) {
    waitingSecond_ = false;
    return PressEvent::Short;
  }

  return PressEvent::None;
}

// ============================================================
//  Enkodér KY-040
//  Čte se v přerušení při každé změně CLK nebo DT, takže se
//  neztratí kroky ani při rychlém točení. Tabulka určuje směr
//  podle předchozího a nového stavu obou pinů.
// ============================================================

static volatile int16_t encSteps = 0;
static volatile uint8_t encState = 0;
static portMUX_TYPE encMux = portMUX_INITIALIZER_UNLOCKED;

static DRAM_ATTR const int8_t ENC_TABLE[16] = {
   0, -1,  1,  0,
   1,  0,  0, -1,
  -1,  0,  0,  1,
   0,  1, -1,  0
};

static void IRAM_ATTR encoderIsr() {
  const uint8_t ab = (digitalRead(ENC_CLK_PIN) << 1) | digitalRead(ENC_DT_PIN);
  portENTER_CRITICAL_ISR(&encMux);
  encState = ((encState << 2) | ab) & 0x0F;
  encSteps += ENC_TABLE[encState];
  portEXIT_CRITICAL_ISR(&encMux);
}

void encoderBegin() {
  pinMode(ENC_CLK_PIN, INPUT_PULLUP);
  pinMode(ENC_DT_PIN, INPUT_PULLUP);
  encState = (digitalRead(ENC_CLK_PIN) << 1) | digitalRead(ENC_DT_PIN);
  attachInterrupt(digitalPinToInterrupt(ENC_CLK_PIN), encoderIsr, CHANGE);
  attachInterrupt(digitalPinToInterrupt(ENC_DT_PIN), encoderIsr, CHANGE);
}

int8_t encoderRead() {
  static int16_t leftover = 0;  // kroky, které ještě nedaly celé cvaknutí

  portENTER_CRITICAL(&encMux);
  const int16_t steps = encSteps;
  encSteps = 0;
  portEXIT_CRITICAL(&encMux);

  leftover += steps;
  const int8_t clicks = leftover / ENCODER_STEPS_PER_CLICK;
  leftover -= clicks * ENCODER_STEPS_PER_CLICK;

  return ENCODER_REVERSE ? -clicks : clicks;
}
