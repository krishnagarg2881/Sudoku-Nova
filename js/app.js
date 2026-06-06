/**
 * Sudoku Nova - Application Controller
 */

// Application State
let activeMode = 'play'; // 'play' or 'solve'
let currentGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
let initialGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
let solutionGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
let notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));

let selectedRow = null;
let selectedCol = null;
let pencilMode = false;
let currentDifficulty = 'easy';

// Undo/Redo Stacks
let undoStack = [];
let redoStack = [];

// Game Timer
let timerInterval = null;
let timerSeconds = 0;
let isTimerRunning = false;

// Visualizer State
let isVisualizing = false;
let isVisualizerPaused = false;
let visualizerGenerator = null;
let visualizerTimeout = null;
let visualizerSavedGrid = null;

// Initialize App on DOM Load
document.addEventListener('DOMContentLoaded', () => {
    initDOMGrid();
    setupEventListeners();
    loadGameState() || startNewGame('easy');
});

/**
 * Creates the cell elements in the DOM
 */
function initDOMGrid() {
    const gridContainer = document.getElementById('sudoku-grid');
    gridContainer.innerHTML = ''; // Clear fallback

    for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
            const cell = document.createElement('div');
            cell.className = 'sudoku-cell';
            cell.dataset.row = r;
            cell.dataset.col = c;
            cell.tabIndex = 0;

            // Cell Value Span
            const valSpan = document.createElement('span');
            valSpan.className = 'cell-value';
            cell.appendChild(valSpan);

            // Pencil notes (3x3 grid)
            const notesGrid = document.createElement('div');
            notesGrid.className = 'cell-notes';
            for (let n = 1; n <= 9; n++) {
                const noteSpan = document.createElement('span');
                noteSpan.className = 'note-digit';
                noteSpan.dataset.note = n;
                noteSpan.textContent = n;
                notesGrid.appendChild(noteSpan);
            }
            cell.appendChild(notesGrid);

            gridContainer.appendChild(cell);
        }
    }
}

/**
 * Attaches event listeners to DOM elements
 */
function setupEventListeners() {
    // Cell Click selection
    const gridContainer = document.getElementById('sudoku-grid');
    gridContainer.addEventListener('click', (e) => {
        if (isVisualizing) return;
        const cell = e.target.closest('.sudoku-cell');
        if (!cell) return;

        const r = parseInt(cell.dataset.row);
        const c = parseInt(cell.dataset.col);
        selectCell(r, c);
    });

    // Keyboard navigation and entry
    document.addEventListener('keydown', handleKeyDown);

    // Mode Selector Buttons
    document.getElementById('btn-play-mode').addEventListener('click', () => switchMode('play'));
    document.getElementById('btn-solve-mode').addEventListener('click', () => switchMode('solve'));

    // Difficulty Buttons
    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            if (isVisualizing) return;
            const diff = e.target.dataset.diff;
            document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            startNewGame(diff);
        });
    });

    // On-screen Input Keypad
    document.querySelectorAll('.key-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (isVisualizing) return;
            const val = parseInt(btn.dataset.val);
            handleInput(val);
        });
    });

    // Action buttons
    document.getElementById('btn-pencil').addEventListener('click', togglePencilMode);
    document.getElementById('btn-hint').addEventListener('click', provideHint);
    document.getElementById('btn-undo').addEventListener('click', undo);
    document.getElementById('btn-redo').addEventListener('click', redo);
    document.getElementById('btn-restart').addEventListener('click', resetToInitial);
    document.getElementById('btn-clear').addEventListener('click', clearBoard);

    // Solver Actions
    document.getElementById('btn-instant-solve').addEventListener('click', triggerInstantSolve);
    document.getElementById('btn-visual-solve').addEventListener('click', startVisualization);
    document.getElementById('btn-viz-pause').addEventListener('click', pauseVisualization);
    document.getElementById('btn-viz-stop').addEventListener('click', stopVisualization);

    // Speed Slider Input
    document.getElementById('slider-speed').addEventListener('input', () => {
        // Real-time speed adjustment during visualization
        if (isVisualizing && !isVisualizerPaused) {
            clearTimeout(visualizerTimeout);
            tickVisualizer();
        }
    });
}

/**
 * Handle input value (1-9 or 0 for clear/erase) on selected cell
 */
function handleInput(val) {
    if (selectedRow === null || selectedCol === null) return;
    
    // Cannot mutate clues in play mode
    if (activeMode === 'play' && isClue(selectedRow, selectedCol)) return;

    saveHistoryState();

    if (val === 0) {
        // Clear value and notes
        currentGrid[selectedRow][selectedCol] = 0;
        notes[selectedRow][selectedCol].clear();
    } else {
        if (pencilMode) {
            // Toggle pencil notes
            currentGrid[selectedRow][selectedCol] = 0; // Clear solid value first
            const cellNotes = notes[selectedRow][selectedCol];
            if (cellNotes.has(val)) {
                cellNotes.delete(val);
            } else {
                cellNotes.add(val);
            }
        } else {
            // Place solid value, clear notes
            currentGrid[selectedRow][selectedCol] = val;
            notes[selectedRow][selectedCol].clear();
        }
    }

    renderCell(selectedRow, selectedCol);
    updateHighlights();
    updateErrors();
    saveToLocalStorage();
    checkCompletion();
}

/**
 * Checks if a cell is an initial clue
 */
function isClue(r, c) {
    return initialGrid[r][c] !== 0;
}

/**
 * Select a specific cell, updating visual highlights
 */
function selectCell(r, c) {
    selectedRow = r;
    selectedCol = c;
    updateHighlights();
}

/**
 * Handle Arrow Keys navigation and Digit keyboard inputs
 */
function handleKeyDown(e) {
    if (isVisualizing) return;

    // Arrow Key Navigation
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        if (selectedRow === null || selectedCol === null) {
            selectCell(0, 0);
            return;
        }

        let r = selectedRow;
        let c = selectedCol;

        if (e.key === 'ArrowUp') r = (r - 1 + 9) % 9;
        else if (e.key === 'ArrowDown') r = (r + 1) % 9;
        else if (e.key === 'ArrowLeft') c = (c - 1 + 9) % 9;
        else if (e.key === 'ArrowRight') c = (c + 1) % 9;

        selectCell(r, c);
        const activeCellEl = getCellElement(r, c);
        if (activeCellEl) activeCellEl.focus();
        return;
    }

    // Number Inputs (1-9)
    if (e.key >= '1' && e.key <= '9') {
        handleInput(parseInt(e.key));
        return;
    }

    // Clear Inputs (Delete, Backspace, or 0)
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleInput(0);
        return;
    }

    // Toggle pencil shortcut with 'N'
    if (e.key.toLowerCase() === 'n') {
        togglePencilMode();
        return;
    }
}

/**
 * Updates DOM highlights of cells based on selection
 */
function updateHighlights() {
    const cells = document.querySelectorAll('.sudoku-cell');
    
    // Clear highlights
    cells.forEach(c => {
        c.classList.remove('selected', 'highlighted', 'same-value');
    });

    if (selectedRow === null || selectedCol === null) return;

    const val = currentGrid[selectedRow][selectedCol];

    cells.forEach(cell => {
        const r = parseInt(cell.dataset.row);
        const c = parseInt(cell.dataset.col);

        // Highlight selected cell
        if (r === selectedRow && c === selectedCol) {
            cell.classList.add('selected');
        } 
        // Highlight active Row, Column and 3x3 block
        else if (
            r === selectedRow || 
            c === selectedCol || 
            (Math.floor(r / 3) === Math.floor(selectedRow / 3) && Math.floor(c / 3) === Math.floor(selectedCol / 3))
        ) {
            cell.classList.add('highlighted');
        }

        // Highlight matching values
        if (val !== 0 && currentGrid[r][c] === val && (r !== selectedRow || c !== selectedCol)) {
            cell.classList.add('same-value');
        }
    });
}

/**
 * Renders the state of all cells in the DOM
 */
function renderGrid() {
    for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
            renderCell(r, c);
        }
    }
    updateHighlights();
    updateErrors();
}

/**
 * Renders a single cell's state
 */
function renderCell(r, c) {
    const cellEl = getCellElement(r, c);
    if (!cellEl) return;

    const val = currentGrid[r][c];
    const valSpan = cellEl.querySelector('.cell-value');
    const notesEl = cellEl.querySelector('.cell-notes');

    // Clean class list
    cellEl.classList.remove('clue', 'user-val');

    if (val !== 0) {
        valSpan.textContent = val;
        notesEl.classList.add('hidden');

        if (initialGrid[r][c] !== 0) {
            cellEl.classList.add('clue');
        } else {
            cellEl.classList.add('user-val');
        }
    } else {
        valSpan.textContent = '';
        notesEl.classList.remove('hidden');

        // Draw active pencil notes
        const cellNotes = notes[r][c];
        const noteDigits = notesEl.querySelectorAll('.note-digit');
        noteDigits.forEach(noteSpan => {
            const digit = parseInt(noteSpan.dataset.note);
            if (cellNotes.has(digit)) {
                noteSpan.classList.add('active');
            } else {
                noteSpan.classList.remove('active');
            }
        });
    }
}

/**
 * Resolves DOM element for specific row and col index
 */
function getCellElement(r, c) {
    return document.querySelector(`.sudoku-cell[data-row="${r}"][data-col="${c}"]`);
}

/**
 * Switch mode between playing generated puzzles and inputting custom board to solve
 */
function switchMode(mode) {
    if (isVisualizing) return;
    if (activeMode === mode) return;

    activeMode = mode;
    
    document.getElementById('btn-play-mode').classList.toggle('active', mode === 'play');
    document.getElementById('btn-solve-mode').classList.toggle('active', mode === 'solve');

    document.getElementById('play-options').classList.toggle('hidden', mode !== 'play');
    document.getElementById('solve-options').classList.toggle('hidden', mode !== 'solve');
    document.getElementById('timer-container').classList.toggle('hidden', mode !== 'play');

    selectedRow = null;
    selectedCol = null;
    hideStatus();
    
    if (mode === 'play') {
        startNewGame(currentDifficulty);
    } else {
        // Solve Mode - Start with clean slate
        stopTimer();
        clearBoardData();
        renderGrid();
    }
    saveToLocalStorage();
}

/**
 * Clears board state completely (For Custom Solver Mode)
 */
function clearBoardData() {
    currentGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
    initialGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
    solutionGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
    notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));
    undoStack = [];
    redoStack = [];
    updateUndoRedoButtons();
}

/**
 * Clear all inputs on the board (retaining custom solver state or resetting play state)
 */
function clearBoard() {
    if (isVisualizing) return;
    saveHistoryState();
    clearBoardData();
    renderGrid();
    hideStatus();
    saveToLocalStorage();
}

/**
 * Generate a new Sudoku game of a given difficulty
 */
function startNewGame(difficulty) {
    currentDifficulty = difficulty;
    showStatus('Generating new game...', 'info');

    // Slight delay to allow DOM render of generating state
    setTimeout(() => {
        const { puzzle, solution } = SudokuSolver.generatePuzzle(difficulty);
        
        currentGrid = puzzle.map(row => [...row]);
        initialGrid = puzzle.map(row => [...row]);
        solutionGrid = solution.map(row => [...row]);
        notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));
        
        undoStack = [];
        redoStack = [];
        updateUndoRedoButtons();
        
        renderGrid();
        hideStatus();

        // Start Timer
        resetTimer();
        startTimer();

        saveToLocalStorage();
    }, 50);
}

/**
 * Reset board to the original clue set
 */
function resetToInitial() {
    if (isVisualizing) return;
    saveHistoryState();
    
    currentGrid = initialGrid.map(row => [...row]);
    notes = Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => new Set()));
    
    renderGrid();
    hideStatus();
    saveToLocalStorage();
}

/**
 * Toggle between entering main values or pencil markings
 */
function togglePencilMode() {
    pencilMode = !pencilMode;
    const btn = document.getElementById('btn-pencil');
    btn.classList.toggle('active', pencilMode);
    btn.querySelector('.status-indicator').textContent = pencilMode ? 'ON' : 'OFF';
}

/**
 * Perform instant backtrack solve of board and update state
 */
function triggerInstantSolve() {
    if (isVisualizing) return;

    if (updateErrors()) {
        showStatus('Please resolve board conflicts before solving.', 'error');
        return;
    }

    saveHistoryState();
    
    const boardToSolve = currentGrid.map(row => [...row]);
    showStatus('Solving...', 'info');

    setTimeout(() => {
        const solved = SudokuSolver.solve(boardToSolve);
        if (solved) {
            // Apply solve
            for (let r = 0; r < 9; r++) {
                for (let c = 0; c < 9; c++) {
                    if (currentGrid[r][c] === 0) {
                        currentGrid[r][c] = boardToSolve[r][c];
                        const cellEl = getCellElement(r, c);
                        cellEl.classList.add('viz-resolved');
                    }
                }
            }
            renderGrid();
            showStatus('Solved instantly!', 'success');
            stopTimer();
        } else {
            showStatus('Unsolvable grid configuration.', 'error');
        }
        updateErrors();
        saveToLocalStorage();
    }, 50);
}

/**
 * Visual Backtracking Solver Animation
 */
function startVisualization() {
    if (isVisualizing) return;

    if (updateErrors()) {
        showStatus('Please resolve board conflicts before solving.', 'error');
        return;
    }

    saveHistoryState();
    selectedRow = null;
    selectedCol = null;
    updateHighlights();

    visualizerSavedGrid = currentGrid.map(row => [...row]);
    const boardToSolve = currentGrid.map(row => [...row]);
    
    visualizerGenerator = SudokuSolver.solveVisualizer(boardToSolve);
    isVisualizing = true;
    isVisualizerPaused = false;

    // Show controls
    document.getElementById('viz-run-controls').classList.remove('hidden');
    document.getElementById('card-play-helpers').style.opacity = '0.5';
    disableControls(true);

    showStatus('Backtracking through solutions...', 'info');
    stopTimer();

    tickVisualizer();
}

/**
 * Frame update for visualization
 */
function tickVisualizer() {
    if (!isVisualizing || isVisualizerPaused) return;

    const next = visualizerGenerator.next();

    if (next.done) {
        endVisualization(next.value);
        return;
    }

    const { type, row, col, val } = next.value;

    if (type === 'try') {
        currentGrid[row][col] = val;
        const cellEl = getCellElement(row, col);
        cellEl.classList.remove('viz-backtrack');
        cellEl.classList.add('viz-try');
        cellEl.querySelector('.cell-value').textContent = val;
    } else if (type === 'backtrack') {
        currentGrid[row][col] = 0;
        const cellEl = getCellElement(row, col);
        cellEl.classList.remove('viz-try');
        cellEl.classList.add('viz-backtrack');
        cellEl.querySelector('.cell-value').textContent = '';
        
        setTimeout(() => {
            if (currentGrid[row][col] === 0) {
                cellEl.classList.remove('viz-backtrack');
            }
        }, 250);
    } else if (type === 'success') {
        endVisualization(true);
        return;
    }

    const speedVal = parseInt(document.getElementById('slider-speed').value);
    const delay = speedVal === 100 ? 1 : Math.max(1, Math.floor((100 - speedVal) * 8.5));
    visualizerTimeout = setTimeout(tickVisualizer, delay);
}

/**
 * Pauses / Resumes visual solver
 */
function pauseVisualization() {
    if (!isVisualizing) return;
    const btn = document.getElementById('btn-viz-pause');
    if (isVisualizerPaused) {
        isVisualizerPaused = false;
        btn.innerHTML = `
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
            Pause
        `;
        tickVisualizer();
    } else {
        isVisualizerPaused = true;
        btn.innerHTML = `
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            Resume
        `;
        clearTimeout(visualizerTimeout);
    }
}

/**
 * Stops solver process and restores board
 */
function stopVisualization() {
    if (!isVisualizing) return;
    clearTimeout(visualizerTimeout);
    isVisualizing = false;
    isVisualizerPaused = false;

    // Reset grid
    currentGrid = visualizerSavedGrid.map(row => [...row]);
    renderGrid();

    // Reset cells class
    document.querySelectorAll('.sudoku-cell').forEach(c => {
        c.classList.remove('viz-try', 'viz-backtrack', 'viz-resolved');
    });

    document.getElementById('viz-run-controls').classList.add('hidden');
    document.getElementById('card-play-helpers').style.opacity = '1';
    disableControls(false);

    showStatus('Visualization stopped.', 'error');
    if (activeMode === 'play') startTimer();
    
    saveToLocalStorage();
}

/**
 * Finishes visual solver
 */
function endVisualization(solved) {
    isVisualizing = false;
    clearTimeout(visualizerTimeout);

    document.getElementById('viz-run-controls').classList.add('hidden');
    document.getElementById('card-play-helpers').style.opacity = '1';
    disableControls(false);

    if (solved) {
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                const cellEl = getCellElement(r, c);
                if (visualizerSavedGrid[r][c] === 0) {
                    cellEl.classList.add('viz-resolved');
                    cellEl.classList.add('user-val');
                }
            }
        }
        showStatus('Puzzle solved successfully!', 'success');
    } else {
        showStatus('Unsolvable configuration.', 'error');
    }
    updateErrors();
    saveToLocalStorage();
}

/**
 * Lock board and play controls during active solve visualizing
 */
function disableControls(disabled) {
    document.querySelectorAll('.key-btn').forEach(b => b.disabled = disabled);
    document.querySelectorAll('.diff-btn').forEach(b => b.disabled = disabled);
    document.getElementById('btn-play-mode').disabled = disabled;
    document.getElementById('btn-solve-mode').disabled = disabled;
    document.getElementById('btn-instant-solve').disabled = disabled;
    document.getElementById('btn-visual-solve').disabled = disabled;
    document.getElementById('btn-restart').disabled = disabled;
    document.getElementById('btn-clear').disabled = disabled;
}

/**
 * Provide a hint by filling in one empty cell using solver solutions
 */
function provideHint() {
    if (isVisualizing) return;
    if (selectedRow === null || selectedCol === null) {
        showStatus('Select an empty cell to get a hint.', 'error');
        return;
    }

    if (currentGrid[selectedRow][selectedCol] !== 0) {
        showStatus('Select an empty cell for a hint.', 'error');
        return;
    }

    // Check if board already has conflicts
    if (updateErrors()) {
        showStatus('Resolve board conflicts before requesting hints.', 'error');
        return;
    }

    // In Play Mode, we have solution pre-generated
    if (activeMode === 'play') {
        const correctVal = solutionGrid[selectedRow][selectedCol];
        if (correctVal !== 0) {
            saveHistoryState();
            currentGrid[selectedRow][selectedCol] = correctVal;
            renderCell(selectedRow, selectedCol);
            updateHighlights();
            checkCompletion();
            saveToLocalStorage();
        }
        return;
    }

    // In Custom Solver Mode, run solver on copy of board
    const boardCopy = currentGrid.map(row => [...row]);
    showStatus('Calculating hint...', 'info');

    setTimeout(() => {
        const solvable = SudokuSolver.solve(boardCopy);
        if (solvable) {
            const correctVal = boardCopy[selectedRow][selectedCol];
            saveHistoryState();
            currentGrid[selectedRow][selectedCol] = correctVal;
            renderCell(selectedRow, selectedCol);
            updateHighlights();
            hideStatus();
            saveToLocalStorage();
        } else {
            showStatus('The current board state is unsolvable.', 'error');
        }
    }, 50);
}

/**
 * Pushes the current grid state onto the Undo stack and resets Redo
 */
function saveHistoryState() {
    const historyState = {
        grid: currentGrid.map(row => [...row]),
        notes: notes.map(row => row.map(cellNotes => new Set(cellNotes)))
    };
    undoStack.push(historyState);
    redoStack = [];
    updateUndoRedoButtons();
}

/**
 * Undo last action
 */
function undo() {
    if (undoStack.length === 0 || isVisualizing) return;

    const currentState = {
        grid: currentGrid.map(row => [...row]),
        notes: notes.map(row => row.map(cellNotes => new Set(cellNotes)))
    };
    redoStack.push(currentState);

    const prevState = undoStack.pop();
    currentGrid = prevState.grid.map(row => [...row]);
    notes = prevState.notes.map(row => row.map(cellNotes => new Set(cellNotes)));

    renderGrid();
    updateUndoRedoButtons();
    saveToLocalStorage();
}

/**
 * Redo last action
 */
function redo() {
    if (redoStack.length === 0 || isVisualizing) return;

    const currentState = {
        grid: currentGrid.map(row => [...row]),
        notes: notes.map(row => row.map(cellNotes => new Set(cellNotes)))
    };
    undoStack.push(currentState);

    const nextState = redoStack.pop();
    currentGrid = nextState.grid.map(row => [...row]);
    notes = nextState.notes.map(row => row.map(cellNotes => new Set(cellNotes)));

    renderGrid();
    updateUndoRedoButtons();
    saveToLocalStorage();
}

/**
 * Updates enable/disable state of UI Undo/Redo actions
 */
function updateUndoRedoButtons() {
    document.getElementById('btn-undo').disabled = undoStack.length === 0;
    document.getElementById('btn-redo').disabled = redoStack.length === 0;
}

/**
 * Real-time Duplicate Checking
 * Returns true if board has any conflicts
 */
function updateErrors() {
    document.querySelectorAll('.sudoku-cell').forEach(c => c.classList.remove('error'));

    const errorCoords = new Set();

    // Check Rows for duplicates
    for (let r = 0; r < 9; r++) {
        const valMap = {};
        for (let c = 0; c < 9; c++) {
            const val = currentGrid[r][c];
            if (val !== 0) {
                if (!valMap[val]) valMap[val] = [];
                valMap[val].push(c);
            }
        }
        for (const val in valMap) {
            if (valMap[val].length > 1) {
                valMap[val].forEach(c => errorCoords.add(`${r},${c}`));
            }
        }
    }

    // Check Columns for duplicates
    for (let c = 0; c < 9; c++) {
        const valMap = {};
        for (let r = 0; r < 9; r++) {
            const val = currentGrid[r][c];
            if (val !== 0) {
                if (!valMap[val]) valMap[val] = [];
                valMap[val].push(r);
            }
        }
        for (const val in valMap) {
            if (valMap[val].length > 1) {
                valMap[val].forEach(r => errorCoords.add(`${r},${c}`));
            }
        }
    }

    // Check 3x3 Boxes for duplicates
    for (let box = 0; box < 9; box++) {
        const valMap = {};
        const startR = 3 * Math.floor(box / 3);
        const startC = 3 * (box % 3);

        for (let i = 0; i < 9; i++) {
            const r = startR + Math.floor(i / 3);
            const c = startC + (i % 3);
            const val = currentGrid[r][c];
            if (val !== 0) {
                if (!valMap[val]) valMap[val] = [];
                valMap[val].push({ r, c });
            }
        }
        for (const val in valMap) {
            if (valMap[val].length > 1) {
                valMap[val].forEach(({ r, c }) => errorCoords.add(`${r},${c}`));
            }
        }
    }

    // Highlight errant cells
    errorCoords.forEach(coord => {
        const [r, c] = coord.split(',').map(Number);
        const cellEl = getCellElement(r, c);
        if (cellEl) cellEl.classList.add('error');
    });

    return errorCoords.size > 0;
}

/**
 * Checks if the user successfully completed the game
 */
function checkCompletion() {
    const isFull = currentGrid.every(row => row.every(val => val !== 0));
    const hasErrors = updateErrors();

    if (isFull && !hasErrors) {
        stopTimer();
        showStatus(`Congratulations! Puzzle solved in ${formatTime(timerSeconds)}!`, 'success');
        selectedRow = null;
        selectedCol = null;
        updateHighlights();
    }
}

/**
 * Timer Functions
 */
function startTimer() {
    if (isTimerRunning || activeMode !== 'play') return;
    isTimerRunning = true;
    timerInterval = setInterval(() => {
        timerSeconds++;
        document.getElementById('timer-text').textContent = formatTime(timerSeconds);
    }, 1000);
}

function stopTimer() {
    if (!isTimerRunning) return;
    isTimerRunning = false;
    clearInterval(timerInterval);
}

function resetTimer() {
    stopTimer();
    timerSeconds = 0;
    document.getElementById('timer-text').textContent = '00:00';
}

function formatTime(totalSeconds) {
    const min = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
    const sec = (totalSeconds % 60).toString().padStart(2, '0');
    return `${min}:${sec}`;
}

/**
 * LocalStorage State Management
 */
function saveToLocalStorage() {
    if (isVisualizing) return; // Do not save state in the middle of solving visualizing

    const stateToSave = {
        activeMode,
        currentGrid,
        initialGrid,
        solutionGrid,
        // Convert Sets in notes to Arrays to make them JSON stringifiable
        notes: notes.map(row => row.map(cellNotes => Array.from(cellNotes))),
        timerSeconds,
        currentDifficulty,
        undoStack: undoStack.map(state => ({
            grid: state.grid,
            notes: state.notes.map(row => row.map(cellNotes => Array.from(cellNotes)))
        })),
        redoStack: redoStack.map(state => ({
            grid: state.grid,
            notes: state.notes.map(row => row.map(cellNotes => Array.from(cellNotes)))
        }))
    };
    
    try {
        localStorage.setItem('sudoku_nova_save', JSON.stringify(stateToSave));
    } catch (e) {
        console.error('Error saving state to localStorage', e);
    }
}

function loadGameState() {
    try {
        const saved = localStorage.getItem('sudoku_nova_save');
        if (!saved) return false;

        const state = JSON.parse(saved);
        
        activeMode = state.activeMode || 'play';
        currentGrid = state.currentGrid;
        initialGrid = state.initialGrid;
        solutionGrid = state.solutionGrid;
        notes = state.notes.map(row => row.map(arr => new Set(arr)));
        timerSeconds = state.timerSeconds || 0;
        currentDifficulty = state.currentDifficulty || 'easy';

        // Load Undo/Redo
        if (state.undoStack) {
            undoStack = state.undoStack.map(s => ({
                grid: s.grid,
                notes: s.notes.map(row => row.map(arr => new Set(arr)))
            }));
        }
        if (state.redoStack) {
            redoStack = state.redoStack.map(s => ({
                grid: s.grid,
                notes: s.notes.map(row => row.map(arr => new Set(arr)))
            }));
        }

        // Apply UI configurations
        document.getElementById('btn-play-mode').classList.toggle('active', activeMode === 'play');
        document.getElementById('btn-solve-mode').classList.toggle('active', activeMode === 'solve');
        document.getElementById('play-options').classList.toggle('hidden', activeMode !== 'play');
        document.getElementById('solve-options').classList.toggle('hidden', activeMode !== 'solve');
        document.getElementById('timer-container').classList.toggle('hidden', activeMode !== 'play');

        document.querySelectorAll('.diff-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.diff === currentDifficulty);
        });

        document.getElementById('timer-text').textContent = formatTime(timerSeconds);
        updateUndoRedoButtons();
        renderGrid();

        if (activeMode === 'play') {
            startTimer();
        }

        return true;
    } catch (e) {
        console.error('Error loading game state', e);
        return false;
    }
}

/**
 * Status Alert Overlay Messages
 */
function showStatus(msg, type = 'info') {
    const el = document.getElementById('status-message');
    el.textContent = msg;
    el.className = `status-message ${type}`;
}

function hideStatus() {
    const el = document.getElementById('status-message');
    el.className = 'status-message hidden';
}
