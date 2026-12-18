// Загрузка и применение пресетов

// Текущий пресет
let currentPreset = getStorageValue('currentPreset', 'R220G3');

// Ссылка на строку select-85 (для правила gpu-1)
let row85Ref = null;

/**
 * Очистить все значения перед загрузкой нового пресета
 */
function resetPage() {
  // Сбрасываем drive/network count
  const driveCount = getElement(CONFIG.ELEMENTS.DRIVE_COUNT);
  const networkCount = getElement(CONFIG.ELEMENTS.NETWORK_COUNT);
  if (driveCount) driveCount.value = '0';
  if (networkCount) networkCount.value = '1';

  // Удаляем все клоны
  const driveContainer = getElement(CONFIG.ELEMENTS.DRIVE_CONTAINER);
  const networkContainer = getElement(CONFIG.ELEMENTS.NETWORK_CONTAINER);
  if (driveContainer) removeClones(driveContainer);
  if (networkContainer) removeClones(networkContainer);

  // Полностью очищаем ВСЕ селекты (удаляем старые опции)
  const allSelects = document.querySelectorAll('select');
  allSelects.forEach(select => {
    if (select.id === CONFIG.ELEMENTS.PRESET_SELECTOR) return;
    select.innerHTML = '';
    select.value = '';
    select.disabled = false;
  });

  // Сбрасываем скрытые строки
  const allRows = document.querySelectorAll('#dataTable tbody tr');
  allRows.forEach(row => {
    row.style.display = '';
    row.style.removeProperty('background-color');
  });

  // Сбрасываем select-85
  row85Ref = null;

  // Сбрасываем корзину
  const lffRadio = getElement('lffRadio');
  if (lffRadio) lffRadio.checked = true;

  // Очищаем артикул и количество
  const articleInput = getElement('articleInput');
  const quantityInput = getElement('quantityInput');
  if (articleInput) articleInput.value = '';
  if (quantityInput) quantityInput.value = '1';
}

/**
 * Найти строку select-85 по тексту первой ячейки
 */
function findRow85() {
  const rows = document.querySelectorAll('#dataTable > tbody > tr');
  for (let i = 0; i < rows.length; i++) {
    const firstCell = rows[i].querySelector('td:first-child');
    if (firstCell && firstCell.textContent.trim() === 'Требования к функциям графического контроллера') {
      return rows[i];
    }
  }
  return null;
}

/**
 * Применить пресет
 * @param {string} presetName - имя пресета
 */
function applyPreset(presetName) {
  removeStorageValue('currentPreset');

  // Очищаем предыдущие значения
  resetPage();

  // Загружаем специфичный пресет
  const presetFile = CONFIG.PRESET_FILES[presetName];

  fetch(CONFIG.PRESETS_PATH + presetFile)
    .then(res => {
      if (!res.ok) throw new Error(`Ошибка загрузки ${presetFile}`);
      return res.json();
    })
    .then(presetOptions => {
      updateSelects(presetOptions);

      // Находим строку select-85 ПОСЛЕ заполнения селектов
      row85Ref = findRow85();

      // Применяем подсказки из пресета
      applyHints(presetOptions.hints || {});

      // Применяем правила пресета
      applyPresetRules(presetOptions.rules || {});

      // Настраиваем слушатели для динамического применения правил
      setupRuleListeners(presetOptions.rules || {});

      // Инициализация: запускаем обработчики для "Удалить" и зависимостей
      ['gpu-1', 'hba-1', 'controller-3', 'network-2'].forEach(id => {
        const el = getElement(id);
        if (el) el.dispatchEvent(new Event('change'));
      });

      // controller-1 обрабатывается отдельно
      handleController1Delete();

      // GPU-1 = "Удалить" → скрываем select-85
      const gpu1 = getElement('gpu-1');
      if (gpu1 && row85Ref) {
        function isGpu1Delete() {
          return getSelectedText(gpu1).includes('Удалить');
        }

        // Обработчик: скрываем ПОСЛЕ checkRows
        if (!gpu1.disabled) {
          gpu1.addEventListener('change', function () {
            checkRows();
            if (isGpu1Delete()) {
              row85Ref.style.display = 'none';
            } else {
              row85Ref.style.display = '';
            }
          });
        }
      }

      // Инициализация обработчиков корзины (после заполнения селектов)
      initBasketTypeHandlers();

      // Применяем правило GPU-1 в самом конце — после всех checkRows
      const finalGpu1 = getElement('gpu-1');
      if (finalGpu1 && row85Ref && getSelectedText(finalGpu1).includes('Удалить')) {
        row85Ref.style.display = 'none';
      }

      currentPreset = presetName;
      setStorageValue('currentPreset', presetName);

      // Блокируем sffRadio для пресета 4208
      const sffRadio = getElement('sffRadio');
      if (sffRadio) {
        const presetSelector = getElement(CONFIG.ELEMENTS.PRESET_SELECTOR);
        sffRadio.disabled = presetSelector && presetSelector.value === '4208';
      }
    })
    .catch(err => {
      console.error('Ошибка загрузки пресета:', err);
    });
}

/**
 * Применить правила, специфичные для пресета
 * @param {Object} rules - объект правил { ruleName: { trigger, target, action } }
 */
function applyPresetRules(rules) {
  for (const ruleName in rules) {
    const rule = rules[ruleName];
    const triggerEl = getElement(rule.trigger);
    if (!triggerEl) continue;

    const selectedText = getSelectedText(triggerEl);

    let conditionMet = false;
    if (rule.condition) {
      conditionMet = selectedText === rule.condition;
    } else {
      conditionMet = selectedText.includes(rule.conditionText || 'Удалить');
    }

    if (!conditionMet) continue;

    applyRuleAction(rule);
  }

  checkRows();
}

/**
 * Применить действие правила
 * @param {Object} rule - правило
 */
function applyRuleAction(rule) {
  const targetEl = getElement(rule.target);
  if (!targetEl) return;

  if (rule.action === 'hide') {
    const row = targetEl.closest('tr');
    if (row) {
      row.style.display = 'none';
      row.style.removeProperty('background-color');
    }
  } else if (rule.action === 'disable') {
    targetEl.disabled = true;
    targetEl.value = '';
  } else if (rule.action === 'clear') {
    targetEl.value = '';
  } else if (rule.action === 'setValue') {
    let matched = false;
    for (let i = 0; i < targetEl.options.length; i++) {
      if (targetEl.options[i].text === rule.value) {
        targetEl.value = targetEl.options[i].value;
        matched = true;
        break;
      }
    }
    if (!matched) {
      for (let i = 0; i < targetEl.options.length; i++) {
        if (targetEl.options[i].text.includes(rule.value)) {
          targetEl.value = targetEl.options[i].value;
          break;
        }
      }
    }
  }
}

/**
 * Настроить слушатели для правил (динамическое применение)
 * @param {Object} rules - объект правил
 */
function setupRuleListeners(rules) {
  for (const ruleName in rules) {
    const rule = rules[ruleName];
    const triggerEl = getElement(rule.trigger);
    if (!triggerEl) continue;

    if (!triggerEl._presetRules) {
      triggerEl._presetRules = [];
    }
    triggerEl._presetRules.push({ ruleName, rule });

    triggerEl.addEventListener('change', function onRuleChange() {
      const presetRules = this._presetRules || [];
      presetRules.forEach(({ rule }) => {
        const selectedText = getSelectedText(this);

        let conditionMet = false;
        if (rule.condition) {
          conditionMet = selectedText === rule.condition;
        } else {
          conditionMet = selectedText.includes(rule.conditionText || 'Удалить');
        }

        if (rule.action === 'hide') {
          const targetEl = getElement(rule.target);
          if (targetEl) {
            const row = targetEl.closest('tr');
            if (row) {
              if (conditionMet) {
                row.style.display = 'none';
                row.style.removeProperty('background-color');
              } else {
                row.style.display = '';
                row.style.removeProperty('background-color');
              }
            }
          }
          checkRows();
        } else if (conditionMet) {
          applyRuleAction(rule);
          checkRows();
        }
      });
    });
  }
}

/**
 * Загрузить примечания из notes.json
 */
function loadNotes() {
  fetch(CONFIG.PRESETS_PATH + 'notes.json')
    .then(res => res.json())
    .then(notes => {
      NOTE_TEXTS = notes;
    })
    .catch(err => {
      console.error('Ошибка загрузки notes.json:', err);
    });
}

/**
 * Заполнить все селекты опциями
 * @param {Object} options - объект { selectId: [options] }
 */
function updateSelects(options) {
  for (const selectId in options) {
    const select = getElement(selectId);
    if (select) {
      populateSelect(select, options[selectId]);
      if (selectId !== 'controller-4') {
        select.disabled = options[selectId].length <= 1;
      }
      applySingleLongOption(select);
    }
  }
}

/**
 * Применить подсказки из пресета к ячейкам .hint
 * @param {Object} hints - объект { selectId: hintText }
 */
function applyHints(hints) {
  if (!hints || Object.keys(hints).length === 0) return;

  for (const selectId in hints) {
    const select = getElement(selectId);
    if (!select) continue;

    const row = select.closest('tr');
    if (!row) continue;

    const hintCell = row.querySelector('.hint');
    if (hintCell) {
      hintCell.textContent = hints[selectId];
    }
  }
}
