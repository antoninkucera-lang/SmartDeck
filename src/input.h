#pragma once
#include <Arduino.h>

// ============================================================
//  input – čtení tlačítek (krátký / dlouhý / dvojklik) a enkodéru
// ============================================================

enum class PressEvent : uint8_t { None, Short, Long, Double };

const char* pressEventName(PressEvent e);

class Button {
 public:
  void begin(uint8_t pin);

  // longEnabled = false  -> i dlouhé držení se bere jako krátký stisk
  // doubleEnabled = false -> krátký stisk se pošle hned (bez čekání
  //                          na případný druhý klik)
  void configure(bool longEnabled, bool doubleEnabled);

  // Volat v každém loop(). Vrátí událost, nebo None.
  PressEvent update();

 private:
  uint8_t pin_ = 0;
  bool longEnabled_ = true;
  bool doubleEnabled_ = false;

  bool rawLast_ = false;    // poslední surové čtení
  bool pressed_ = false;    // stav po odfiltrování zákmitů
  uint32_t rawChangedAt_ = 0;
  uint32_t pressedAt_ = 0;
  uint32_t releasedAt_ = 0;

  bool longFired_ = false;
  bool waitingSecond_ = false;  // čekáme, jestli přijde 2. klik
  bool isSecondPress_ = false;  // aktuální stisk je 2. klik
};

// Enkodér (jen jeden, čte se přes přerušení)
void encoderBegin();
// Kolik cvaknutí od posledního volání: + doprava, - doleva
int8_t encoderRead();
