import React, { useState, useCallback, useEffect } from 'react';
import './Calculator.css';

const Calculator = () => {
  const [display, setDisplay] = useState('0');
  const [previousValue, setPreviousValue] = useState(null);
  const [operator, setOperator] = useState(null);
  const [waitingForOperand, setWaitingForOperand] = useState(false);
  const [memory, setMemory] = useState(null);

  const formatNumber = (num) => {
    const str = String(num);
    // Limit display length to avoid overflow
    if (str.length > 12) {
      // Try to show in scientific notation if too long
      return Number(num).toExponential(6);
    }
    return str;
  };

  const inputDigit = useCallback((digit) => {
    if (waitingForOperand) {
      setDisplay(String(digit));
      setWaitingForOperand(false);
    } else {
      setDisplay(prev => {
        if (prev === '0' && digit !== '.') return String(digit);
        if (prev.length >= 12) return prev;
        return prev + digit;
      });
    }
  }, [waitingForOperand]);

  const inputDecimal = useCallback(() => {
    if (waitingForOperand) {
      setDisplay('0.');
      setWaitingForOperand(false);
      return;
    }
    setDisplay(prev => {
      if (prev.includes('.')) return prev;
      return prev + '.';
    });
  }, [waitingForOperand]);

  const clearAll = useCallback(() => {
    setDisplay('0');
    setPreviousValue(null);
    setOperator(null);
    setWaitingForOperand(false);
  }, []);

  const clearEntry = useCallback(() => {
    setDisplay('0');
    setWaitingForOperand(false);
  }, []);

  const toggleSign = useCallback(() => {
    setDisplay(prev => {
      if (prev === '0') return prev;
      return prev.startsWith('-') ? prev.slice(1) : '-' + prev;
    });
  }, []);

  const percent = useCallback(() => {
    setDisplay(prev => {
      const num = parseFloat(prev);
      if (isNaN(num)) return '0';
      return formatNumber(num / 100);
    });
  }, []);

  const performOperation = useCallback((nextOperator) => {
    const currentValue = parseFloat(display);

    if (previousValue === null) {
      setPreviousValue(currentValue);
    } else if (operator) {
      const prev = previousValue;
      let result;
      switch (operator) {
        case '+':
          result = prev + currentValue;
          break;
        case '-':
          result = prev - currentValue;
          break;
        case '×':
          result = prev * currentValue;
          break;
        case '÷':
          result = currentValue === 0 ? 'Error' : prev / currentValue;
          break;
        default:
          result = currentValue;
      }

      if (result === 'Error') {
        setDisplay('Error');
        setPreviousValue(null);
        setOperator(null);
        setWaitingForOperand(true);
        return;
      }

      const formatted = formatNumber(result);
      setDisplay(formatted);
      setPreviousValue(parseFloat(formatted));
    }

    if (nextOperator === '=') {
      setPreviousValue(null);
      setOperator(null);
      setWaitingForOperand(true);
    } else {
      setOperator(nextOperator);
      setWaitingForOperand(true);
    }
  }, [display, previousValue, operator]);

  const handleKeyDown = useCallback((e) => {
    const keyMap = {
      '0': () => inputDigit('0'),
      '1': () => inputDigit('1'),
      '2': () => inputDigit('2'),
      '3': () => inputDigit('3'),
      '4': () => inputDigit('4'),
      '5': () => inputDigit('5'),
      '6': () => inputDigit('6'),
      '7': () => inputDigit('7'),
      '8': () => inputDigit('8'),
      '9': () => inputDigit('9'),
      '.': () => inputDecimal(),
      'Enter': () => performOperation('='),
      '=': () => performOperation('='),
      'Escape': () => clearAll(),
      'Backspace': () => clearEntry(),
      '+': () => performOperation('+'),
      '-': () => performOperation('-'),
      '*': () => performOperation('×'),
      '/': () => performOperation('÷'),
      '%': () => percent(),
    };

    const key = e.key;
    if (key in keyMap) {
      e.preventDefault();
      keyMap[key]();
    }
  }, [inputDigit, inputDecimal, clearAll, clearEntry, percent, performOperation]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const displayValue = display.length > 15 
    ? Number(display).toExponential(6) 
    : display;

  const isError = display === 'Error';

  return (
    <div className="calculator">
      <div className="display">
        <div className={`display-value ${isError ? 'error' : ''}`}>
          {displayValue}
        </div>
      </div>
      <div className="buttons">
        <button className="btn function" onClick={clearAll}>AC</button>
        <button className="btn function" onClick={toggleSign}>±</button>
        <button className="btn function" onClick={percent}>%</button>
        <button className="btn operator" onClick={() => performOperation('÷')}>÷</button>
        
        <button className="btn number" onClick={() => inputDigit('7')}>7</button>
        <button className="btn number" onClick={() => inputDigit('8')}>8</button>
        <button className="btn number" onClick={() => inputDigit('9')}>9</button>
        <button className="btn operator" onClick={() => performOperation('×')}>×</button>
        
        <button className="btn number" onClick={() => inputDigit('4')}>4</button>
        <button className="btn number" onClick={() => inputDigit('5')}>5</button>
        <button className="btn number" onClick={() => inputDigit('6')}>6</button>
        <button className="btn operator" onClick={() => performOperation('-')}>−</button>
        
        <button className="btn number" onClick={() => inputDigit('1')}>1</button>
        <button className="btn number" onClick={() => inputDigit('2')}>2</button>
        <button className="btn number" onClick={() => inputDigit('3')}>3</button>
        <button className="btn operator" onClick={() => performOperation('+')}>+</button>
        
        <button className="btn number zero" onClick={() => inputDigit('0')}>0</button>
        <button className="btn number" onClick={inputDecimal}>.</button>
        <button className="btn operator equals" onClick={() => performOperation('=')}>=</button>
      </div>
    </div>
  );
};

export default Calculator;