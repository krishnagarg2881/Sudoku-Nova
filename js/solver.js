/**
 * Sudoku Solver and Generator Engine
 */

class SudokuSolver {
    /**
     * Checks if a value can be placed at board[row][col]
     */
    static isValid(board, row, col, val) {
        for (let i = 0; i < 9; i++) {
            // Check row
            if (board[row][i] === val && i !== col) return false;
            // Check column
            if (board[i][col] === val && i !== row) return false;
            // Check 3x3 box
            const boxRow = 3 * Math.floor(row / 3) + Math.floor(i / 3);
            const boxCol = 3 * Math.floor(col / 3) + (i % 3);
            if (board[boxRow][boxCol] === val && (boxRow !== row || boxCol !== col)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Check if the entire board is valid (no duplicates in rows, columns, or 3x3 boxes)
     */
    static isBoardValid(board) {
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                const val = board[r][c];
                if (val !== 0) {
                    if (!this.isValid(board, r, c, val)) {
                        return false;
                    }
                }
            }
        }
        return true;
    }

    /**
     * Find empty cell with Minimum Remaining Values (MRV heuristic)
     * Returns { row, col, candidates } or null if board is full
     */
    static findBestEmptyCell(board) {
        let bestRow = -1;
        let bestCol = -1;
        let minCandidates = 10;
        let bestCandidatesList = [];

        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                if (board[r][c] === 0) {
                    const candidates = [];
                    for (let val = 1; val <= 9; val++) {
                        if (this.isValid(board, r, c, val)) {
                            candidates.push(val);
                        }
                    }
                    
                    // If a cell has 0 candidates and is empty, this path is dead
                    if (candidates.length < minCandidates) {
                        minCandidates = candidates.length;
                        bestRow = r;
                        bestCol = c;
                        bestCandidatesList = candidates;
                    }
                }
            }
        }

        if (bestRow === -1) return null;
        return { row: bestRow, col: bestCol, candidates: bestCandidatesList };
    }

    /**
     * Solves the board instantly. Returns true if solved, false if unsolvable.
     * Mutates the board.
     */
    static solve(board) {
        const cell = this.findBestEmptyCell(board);
        if (!cell) return true; // No empty cells, board is solved

        const { row, col, candidates } = cell;
        if (candidates.length === 0) return false; // Dead end

        for (const val of candidates) {
            board[row][col] = val;
            if (this.solve(board)) return true;
            board[row][col] = 0; // Backtrack
        }

        return false;
    }

    /**
     * Count solutions for the board, up to a limit.
     * Used to verify uniqueness of generated puzzles.
     */
    static countSolutions(board, limit = 2) {
        let count = 0;

        const solveCount = (grid) => {
            if (count >= limit) return;

            const cell = this.findBestEmptyCell(grid);
            if (!cell) {
                count++;
                return;
            }

            const { row, col, candidates } = cell;
            for (const val of candidates) {
                grid[row][col] = val;
                solveCount(grid);
                grid[row][col] = 0; // Backtrack
                if (count >= limit) return;
            }
        };

        const boardCopy = board.map(row => [...row]);
        solveCount(boardCopy);
        return count;
    }

    /**
     * Generator function that yields backtracking steps for the visualizer.
     * Yields objects like:
     *   { type: 'try', row, col, val }
     *   { type: 'backtrack', row, col }
     *   { type: 'success' }
     *   { type: 'failure' }
     */
    static *solveVisualizer(board) {
        const cell = this.findBestEmptyCell(board);
        if (!cell) {
            yield { type: 'success' };
            return true;
        }

        const { row, col, candidates } = cell;
        if (candidates.length === 0) {
            return false;
        }

        for (const val of candidates) {
            board[row][col] = val;
            yield { type: 'try', row, col, val };

            const success = yield* this.solveVisualizer(board);
            if (success) return true;

            board[row][col] = 0;
            yield { type: 'backtrack', row, col };
        }

        return false;
    }

    /**
     * Generate a new solved board.
     */
    static generateFullBoard() {
        const board = Array.from({ length: 9 }, () => Array(9).fill(0));
        
        const fill = (grid) => {
            const cell = this.findBestEmptyCell(grid);
            if (!cell) return true;

            const { row, col, candidates } = cell;
            // Shuffle candidates to get a random board every time
            const shuffledCandidates = [...candidates].sort(() => Math.random() - 0.5);

            for (const val of shuffledCandidates) {
                grid[row][col] = val;
                if (fill(grid)) return true;
                grid[row][col] = 0;
            }
            return false;
        };

        fill(board);
        return board;
    }

    /**
     * Generate a puzzle based on difficulty.
     * Returns { puzzle, solution }
     * Difficulties: 'easy', 'medium', 'hard', 'expert'
     */
    static generatePuzzle(difficulty = 'medium') {
        const solution = this.generateFullBoard();
        const puzzle = solution.map(row => [...row]);

        // Target remaining clues
        let targetClues = 40;
        if (difficulty === 'easy') targetClues = 46;
        else if (difficulty === 'medium') targetClues = 35;
        else if (difficulty === 'hard') targetClues = 28;
        else if (difficulty === 'expert') targetClues = 23;

        // Create a list of all 81 cell coordinates and shuffle them
        const cells = [];
        for (let r = 0; r < 9; r++) {
            for (let c = 0; c < 9; c++) {
                cells.push({ r, c });
            }
        }
        cells.sort(() => Math.random() - 0.5);

        let cluesCount = 81;
        // Attempt to remove cells one by one
        for (const { r, c } of cells) {
            if (cluesCount <= targetClues) break;

            const temp = puzzle[r][c];
            puzzle[r][c] = 0;
            cluesCount--;

            // Check if removing this cell preserves unique solution
            if (this.countSolutions(puzzle, 2) !== 1) {
                // Not unique, put it back
                puzzle[r][c] = temp;
                cluesCount++;
            }
        }

        return { puzzle, solution };
    }
}

// Export for use in app.js
if (typeof module !== 'undefined' && module.exports) {
    module.exports = SudokuSolver;
} else {
    window.SudokuSolver = SudokuSolver;
}
