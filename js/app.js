const questionList = document.getElementById("questionList");
const quizForm = document.getElementById("quizForm");
const formMessage = document.getElementById("formMessage");
const quizTitleInput = document.getElementById("quizTitle");
const quizDescriptionInput = document.getElementById("quizDescription");
const quizTimeLimitInput = document.getElementById("quizTimeLimit");
const quizList = document.getElementById("quizList");
const listMessage = document.getElementById("listMessage");
const shareMessage = document.getElementById("shareMessage");
const saveQuizButton = document.getElementById("saveQuiz");
const cancelEditButton = document.getElementById("cancelEdit");
const importQuizButton = document.getElementById("importQuizButton");
const quizImportInput = document.getElementById("quizImportInput");
const resultsList = document.getElementById("resultsList");
const resultsMessage = document.getElementById("resultsMessage");
const themeToggleInput = document.getElementById("themeToggle");
const adminLoginPanel = document.getElementById("adminLoginPanel");
const adminLoginForm = document.getElementById("adminLoginForm");
const adminLoginMessage = document.getElementById("adminLoginMessage");
const adminManager = document.getElementById("adminManager");
const adminQuizList = document.getElementById("adminQuizList");
const adminMessage = document.getElementById("adminMessage");
const adminPasswordModal = document.getElementById("adminPasswordModal");
const adminPasswordForm = document.getElementById("adminPasswordForm");
const adminPasswordMessage = document.getElementById("adminPasswordMessage");
const adminCurrentPasswordInput = document.getElementById("adminCurrentPassword");
const adminNewPasswordInput = document.getElementById("adminNewPassword");
const adminConfirmPasswordInput = document.getElementById("adminConfirmPassword");
const databaseName = "x-obra-liter";
const databaseVersion = 1;
const legacyResultsKey = "x-obra-liter-results";
const themePreferenceKey = "x-obra-liter-theme";
const adminPasswordStorageKey = "x-obra-liter-admin-password";
const defaultAdminPasswordSalt = "xol-admin-v1";
const defaultAdminPasswordHash = "bd5b2a83ea3e4997b378f8112134eb2de8838d2b12b785074f614325183593ef";
const minimumQuestionCount = 5;
let questionCount = 0;
let savedQuizzes = [];
let isAdminAuthenticated = false;
let editingQuizId = null;
let activeQuiz = null;
let gameQuestionIndex = 0;
let gameScore = 0;
let selectedGameAnswer = null;
let activeNickname = "";
let gameResults = [];
let gameTimer = null;
let remainingSeconds = 10;
let gameInProgress = false;
let answerResolved = false;
let answerAdvanceTimer = null;
const answerFeedbackDelay = 1800;
let databasePromise = null;

function setTheme(isDark) {
    if (isDark) {
        document.documentElement.setAttribute("data-bs-theme", "dark");
    } else {
        document.documentElement.removeAttribute("data-bs-theme");
    }

    themeToggleInput.checked = isDark;
}

function loadThemePreference() {
    try {
        return window.localStorage.getItem(themePreferenceKey) === "dark";
    } catch (error) {
        console.error("Não foi possível carregar a preferência de tema.", error);
        return false;
    }
}

function saveThemePreference(isDark) {
    try {
        window.localStorage.setItem(themePreferenceKey, isDark ? "dark" : "light");
    } catch (error) {
        console.error("Não foi possível salvar a preferência de tema.", error);
    }
}

async function hashAdminPassword(password, salt) {
    if (!window.crypto || !window.crypto.subtle) {
        throw new Error("A verificação de senha exige um navegador com Web Crypto.");
    }

    const passwordBytes = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await window.crypto.subtle.digest("SHA-256", passwordBytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function getAdminPasswordVerifier() {
    const serializedVerifier = window.localStorage.getItem(adminPasswordStorageKey);
    if (!serializedVerifier) {
        return {
            salt: defaultAdminPasswordSalt,
            hash: defaultAdminPasswordHash,
        };
    }

    let verifier;
    try {
        verifier = JSON.parse(serializedVerifier);
    } catch (error) {
        throw new Error(`A configuração local da senha está inválida: ${error.message}`);
    }

    if (
        !verifier ||
        typeof verifier.salt !== "string" ||
        verifier.salt.length === 0 ||
        typeof verifier.hash !== "string" ||
        !/^[a-f0-9]{64}$/i.test(verifier.hash)
    ) {
        throw new Error("A configuração local da senha está inválida.");
    }

    return verifier;
}

async function verifyAdminPassword(password) {
    const verifier = getAdminPasswordVerifier();
    return (await hashAdminPassword(password, verifier.salt)) === verifier.hash;
}

async function createAdminPasswordVerifier(password) {
    const saltBytes = window.crypto.getRandomValues(new Uint8Array(16));
    const salt = Array.from(saltBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return {
        salt,
        hash: await hashAdminPassword(password, salt),
    };
}

function openDatabase() {
    if (databasePromise) {
        return databasePromise;
    }

    databasePromise = new Promise((resolve, reject) => {
        const request = window.indexedDB.open(databaseName, databaseVersion);

        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains("quizzes")) {
                database.createObjectStore("quizzes", { keyPath: "id" });
            }
            if (!database.objectStoreNames.contains("results")) {
                database.createObjectStore("results", { keyPath: "id" });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Não foi possível abrir o banco local."));
    }).catch((error) => {
        databasePromise = null;
        throw error;
    });

    return databasePromise;
}

async function getAllRecords(storeName) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readonly");
        const request = transaction.objectStore(storeName).getAll();
        let records = [];

        request.onsuccess = () => {
            records = request.result;
        };
        transaction.oncomplete = () => resolve(records);
        transaction.onerror = () => reject(transaction.error || new Error("Não foi possível ler o banco local."));
        transaction.onabort = () => reject(transaction.error || new Error("A leitura do banco local foi interrompida."));
    });
}

async function getRecord(storeName, id) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readonly");
        const request = transaction.objectStore(storeName).get(id);
        let record;

        request.onsuccess = () => {
            record = request.result;
        };
        transaction.oncomplete = () => resolve(record);
        transaction.onerror = () => reject(transaction.error || new Error("Não foi possível ler o banco local."));
        transaction.onabort = () => reject(transaction.error || new Error("A leitura do banco local foi interrompida."));
    });
}

async function putRecord(storeName, record) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readwrite");
        transaction.objectStore(storeName).put(record);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error("Não foi possível gravar no banco local."));
        transaction.onabort = () => reject(transaction.error || new Error("A gravação no banco local foi interrompida."));
    });
}

async function deleteRecord(storeName, id) {
    const database = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readwrite");
        transaction.objectStore(storeName).delete(id);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error("Não foi possível excluir do banco local."));
        transaction.onabort = () => reject(transaction.error || new Error("A exclusão no banco local foi interrompida."));
    });
}

function createRecordId(prefix) {
    const id = window.crypto && typeof window.crypto.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return `${prefix}-${id}`;
}

function createGameSection() {
    const section = document.createElement("section");
    section.id = "jogar";
    section.className = "page-section";
    section.hidden = true;

    const heading = document.createElement("h1");
    heading.className = "mb-3";
    heading.textContent = "Jogar quiz";

    const instructions = document.createElement("p");
    instructions.textContent = "Partida em andamento.";

    const gameMessage = document.createElement("p");
    gameMessage.className = "form-message";
    gameMessage.setAttribute("role", "status");
    gameMessage.setAttribute("aria-live", "polite");

    const gamePanel = document.createElement("div");
    gamePanel.className = "card game-panel";
    gamePanel.hidden = true;
    const gamePanelBody = document.createElement("div");
    gamePanelBody.className = "card-body";

    const gameTitle = document.createElement("h2");
    gameTitle.className = "card-title";
    const gameDescription = document.createElement("p");
    gameDescription.className = "card-text";
    const progress = document.createElement("p");
    progress.className = "text-body-secondary";
    const timer = document.createElement("p");
    timer.className = "game-timer badge rounded-pill";
    timer.setAttribute("role", "timer");
    timer.setAttribute("aria-live", "polite");
    const question = document.createElement("h2");
    question.className = "h4";
    const answers = document.createElement("div");
    answers.className = "answers-grid";

    const actions = document.createElement("div");
    actions.className = "form-actions";

    const cancelGameButton = document.createElement("button");
    cancelGameButton.className = "button button-secondary btn";
    cancelGameButton.type = "button";
    cancelGameButton.textContent = "Cancelar";
    const restartButton = document.createElement("button");
    restartButton.className = "button btn";
    restartButton.type = "button";
    restartButton.textContent = "Jogar novamente";
    restartButton.hidden = true;

    const chooseQuizButton = document.createElement("button");
    chooseQuizButton.className = "button button-secondary btn";
    chooseQuizButton.type = "button";
    chooseQuizButton.textContent = "Escolher outro quiz";
    chooseQuizButton.hidden = true;

    const result = document.createElement("h2");
    result.className = "h4";
    result.hidden = true;

    actions.append(cancelGameButton, restartButton, chooseQuizButton);
    gamePanelBody.append(gameTitle, gameDescription, progress, timer, question, answers, result, actions);
    gamePanel.appendChild(gamePanelBody);
    section.append(heading, instructions, gameMessage, gamePanel);

    const modal = document.createElement("div");
    modal.className = "game-modal";
    modal.hidden = true;
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "gameReportTitle");

    const modalCard = document.createElement("div");
    modalCard.className = "game-modal-card";

    const reportTitle = document.createElement("h2");
    reportTitle.id = "gameReportTitle";
    reportTitle.textContent = "Relatório do quiz";

    const reportText = document.createElement("p");
    const confirmButton = document.createElement("button");
    confirmButton.className = "button btn";
    confirmButton.type = "button";
    confirmButton.textContent = "Ver resultados";

    modalCard.append(reportTitle, reportText, confirmButton);
    modal.appendChild(modalCard);
    section.appendChild(modal);

    document.querySelector("main.content").appendChild(section);

    return {
        section,
        gameMessage,
        gamePanel,
        gameTitle,
        gameDescription,
        progress,
        timer,
        question,
        answers,
        cancelGameButton,
        restartButton,
        chooseQuizButton,
        result,
        modal,
        reportText,
        confirmButton,
    };
}

const gameUi = createGameSection();

function addQuestion() {
    questionCount += 1;

    const questionCard = document.createElement("fieldset");
    questionCard.className = "question-card";

    const heading = document.createElement("legend");
    heading.textContent = `Pergunta ${questionCount}`;
    questionCard.appendChild(heading);

    const removeButton = document.createElement("button");
    removeButton.className = "question-remove-button";
    removeButton.type = "button";
    removeButton.textContent = "x";
    removeButton.setAttribute("aria-label", `Remover pergunta ${questionCount}`);
    removeButton.title = `Remover pergunta ${questionCount}`;
    removeButton.addEventListener("click", () => {
        if (questionList.children.length <= minimumQuestionCount) {
            return;
        }

        questionCard.remove();
        updateQuestionCards();
    });
    questionCard.appendChild(removeButton);

    const questionLabel = document.createElement("label");
    questionLabel.className = "question-field form-label";
    questionLabel.textContent = "Enunciado";

    const questionInput = document.createElement("input");
    questionInput.className = "form-control";
    questionInput.type = "text";
    questionInput.name = "question";
    questionInput.required = true;
    questionInput.placeholder = "Digite a pergunta";
    questionLabel.appendChild(questionInput);
    questionCard.appendChild(questionLabel);

    const answersGrid = document.createElement("div");
    answersGrid.className = "answers-grid";

    for (let answerIndex = 0; answerIndex < 4; answerIndex += 1) {
        const answerField = document.createElement("div");
        answerField.className = "answer-field";

        const answerInputId = `answer-${questionCount}-${answerIndex}`;
        const answerTextLabel = document.createElement("label");
        answerTextLabel.className = "form-label";
        answerTextLabel.htmlFor = answerInputId;
        answerTextLabel.textContent = `Resposta ${answerIndex + 1}`;

        const answerInput = document.createElement("input");
        answerInput.className = "form-control";
        answerInput.type = "text";
        answerInput.id = answerInputId;
        answerInput.name = "answer";
        answerInput.required = true;
        answerInput.placeholder = `Digite a resposta ${answerIndex + 1}`;
        answerField.append(answerTextLabel, answerInput);

        const correctLabel = document.createElement("label");
        correctLabel.className = "correct-option form-check";

        const correctInput = document.createElement("input");
        correctInput.className = "form-check-input";
        correctInput.type = "radio";
        correctInput.name = `correct-${questionCount}`;
        correctInput.value = String(answerIndex);
        correctInput.required = true;
        correctInput.setAttribute("aria-label", `Marcar resposta ${answerIndex + 1} como correta`);
        correctLabel.append(correctInput, " Correta");

        answerField.appendChild(correctLabel);
        answersGrid.appendChild(answerField);
    }

    questionCard.appendChild(answersGrid);
    questionList.appendChild(questionCard);
    updateQuestionCards();
}

function updateQuestionCards() {
    const questionCards = Array.from(questionList.querySelectorAll(".question-card"));
    questionCount = questionCards.length;
    const canRemoveQuestions = questionCount > minimumQuestionCount;

    questionCards.forEach((questionCard, questionIndex) => {
        const questionNumber = questionIndex + 1;
        questionCard.querySelector("legend").textContent = `Pergunta ${questionNumber}`;

        const removeButton = questionCard.querySelector(".question-remove-button");
        removeButton.hidden = !canRemoveQuestions;
        removeButton.setAttribute("aria-label", `Remover pergunta ${questionNumber}`);
        removeButton.title = `Remover pergunta ${questionNumber}`;

        questionCard.querySelectorAll(".answer-field").forEach((answerField, answerIndex) => {
            const answerInput = answerField.querySelector('input[name="answer"]');
            const answerInputId = `answer-${questionNumber}-${answerIndex}`;
            answerInput.id = answerInputId;
            answerField.querySelector("label.form-label").htmlFor = answerInputId;

            const correctInput = answerField.querySelector('input[type="radio"]');
            correctInput.name = `correct-${questionNumber}`;
            correctInput.value = String(answerIndex);
            correctInput.setAttribute("aria-label", `Marcar resposta ${answerIndex + 1} como correta`);
        });
    });
}

function renderQuizList() {
    quizList.replaceChildren();
    const visibleQuizzes = savedQuizzes.filter((quiz) => quiz.active !== false);

    if (visibleQuizzes.length === 0) {
        const emptyItem = document.createElement("li");
        emptyItem.textContent = savedQuizzes.length === 0
            ? "Nenhum quiz cadastrado."
            : "Nenhum quiz ativo disponível.";
        quizList.appendChild(emptyItem);
        return;
    }

    visibleQuizzes.forEach((quiz) => {
        const item = document.createElement("li");
        item.className = "quiz-list-item";

        const title = document.createElement("h2");
        title.textContent = quiz.title;

        const header = document.createElement("div");
        header.className = "quiz-list-item-header";

        const editButton = document.createElement("button");
        editButton.className = "button button-secondary quiz-edit-button";
        editButton.type = "button";
        editButton.dataset.quizId = quiz.id;
        editButton.textContent = "Editar";

        const playButton = document.createElement("button");
        playButton.className = "button quiz-play-button";
        playButton.type = "button";
        playButton.dataset.playQuizId = quiz.id;
        playButton.textContent = "Jogar";

        const actions = document.createElement("div");
        actions.className = "quiz-list-actions";
        actions.append(playButton, editButton);
        header.append(title, actions);

        const description = document.createElement("p");
        description.textContent = quiz.description;

        item.append(header, description);
        quizList.appendChild(item);
    });
}

function renderAdminQuizList() {
    if (!isAdminAuthenticated) {
        return;
    }

    adminQuizList.replaceChildren();
    if (savedQuizzes.length === 0) {
        const emptyItem = document.createElement("li");
        emptyItem.textContent = "Nenhum quiz cadastrado neste navegador.";
        adminQuizList.appendChild(emptyItem);
        return;
    }

    savedQuizzes.forEach((quiz) => {
        const item = document.createElement("li");
        item.className = "quiz-list-item";

        const title = document.createElement("h2");
        title.textContent = quiz.title;

        const statusSwitch = document.createElement("label");
        statusSwitch.className = "theme-switch admin-quiz-status";

        const input = document.createElement("input");
        input.className = "theme-switch-input visually-hidden";
        input.type = "checkbox";
        input.role = "switch";
        input.checked = quiz.active !== false;
        input.setAttribute("aria-label", `Disponibilizar quiz ${quiz.title}`);

        const track = document.createElement("span");
        track.className = "theme-switch-track";
        track.setAttribute("aria-hidden", "true");

        const statusLabel = document.createElement("span");
        statusLabel.className = "admin-quiz-status-label";
        statusLabel.textContent = input.checked ? "Ativo" : "Inativo";

        input.addEventListener("change", () => setQuizActive(quiz.id, input.checked));
        statusSwitch.append(input, track, statusLabel);

        const header = document.createElement("div");
        header.className = "quiz-list-item-header";
        header.append(title, statusSwitch);

        const description = document.createElement("p");
        description.textContent = quiz.description;

        const reviewDetails = document.createElement("details");
        reviewDetails.className = "admin-review-details";

        const reviewSummary = document.createElement("summary");
        reviewSummary.textContent = `Revisar perguntas e respostas (${quiz.questions.length})`;

        const questionList = document.createElement("ol");
        questionList.className = "admin-review-questions";
        quiz.questions.forEach((question) => {
            const questionItem = document.createElement("li");
            const questionText = document.createElement("strong");
            questionText.textContent = question.question;

            const answerList = document.createElement("ul");
            answerList.className = "admin-review-answers";
            question.answers.forEach((answer) => {
                const answerItem = document.createElement("li");
                answerItem.textContent = answer.correct ? `${answer.text} (correta)` : answer.text;
                answerList.appendChild(answerItem);
            });

            questionItem.append(questionText, answerList);
            questionList.appendChild(questionItem);
        });

        reviewDetails.append(reviewSummary, questionList);
        item.append(header, description, reviewDetails);
        adminQuizList.appendChild(item);
    });
}

async function setQuizActive(quizId, active) {
    if (!isAdminAuthenticated) {
        return;
    }

    const quizIndex = savedQuizzes.findIndex((quiz) => quiz.id === quizId);
    if (quizIndex === -1) {
        adminMessage.textContent = "Este quiz não está mais disponível para alteração.";
        return;
    }

    const updatedQuiz = {
        ...savedQuizzes[quizIndex],
        active,
    };

    try {
        await putRecord("quizzes", updatedQuiz);
        savedQuizzes[quizIndex] = updatedQuiz;
        renderQuizList();
        renderAdminQuizList();
        adminMessage.textContent = active ? "Quiz ativado neste navegador." : "Quiz inativado neste navegador.";
    } catch (error) {
        console.error("Não foi possível alterar a disponibilidade do quiz.", error);
        adminMessage.textContent = `Não foi possível alterar a disponibilidade do quiz: ${error.message}`;
        renderAdminQuizList();
    }
}

function downloadActiveManifest() {
    if (!isAdminAuthenticated) {
        return;
    }

    const publishedByFile = new Map();
    savedQuizzes
        .filter((quiz) =>
            quiz.source === "published" &&
            typeof quiz.publishedFileName === "string" &&
            typeof quiz.publishedQuizFileId === "string"
        )
        .forEach((quiz) => {
            if (!publishedByFile.has(quiz.publishedFileName)) {
                publishedByFile.set(quiz.publishedFileName, []);
            }
            publishedByFile.get(quiz.publishedFileName).push(quiz);
        });

    const manifestEntries = Array.from(publishedByFile.entries())
        .sort(([firstFileName], [secondFileName]) => firstFileName.localeCompare(secondFileName))
        .flatMap(([fileName, quizzes]) => {
            const activeQuizIds = quizzes
                .filter((quiz) => quiz.active !== false)
                .map((quiz) => quiz.publishedQuizFileId)
                .sort();
            if (activeQuizIds.length === 0) {
                return [];
            }

            return activeQuizIds.length === quizzes.length
                && activeQuizIds.length === (quizzes[0].publishedQuizCount || quizzes.length)
                ? [fileName]
                : [{ fileName, quizIds: activeQuizIds }];
        });
    const activeQuizCount = savedQuizzes.filter((quiz) => quiz.source === "published" && quiz.active !== false).length;
    const data = JSON.stringify({ quizzes: manifestEntries }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "index.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    adminMessage.textContent = `Manifesto baixado com ${activeQuizCount} quiz(es) ativo(s). Envie-o ao repositório para atualizar a lista pública.`;
}

function setAdminAuthenticated(authenticated) {
    isAdminAuthenticated = authenticated;
    adminLoginPanel.hidden = authenticated;
    adminManager.hidden = !authenticated;
    adminLoginMessage.textContent = "";
    adminMessage.textContent = "";
    renderQuizList();
    if (authenticated) {
        renderAdminQuizList();
    }
}

function closeAdminPasswordModal() {
    adminPasswordModal.hidden = true;
    adminPasswordForm.reset();
    adminPasswordMessage.textContent = "";
    document.getElementById("changeAdminPassword").focus();
}

async function loadResults() {
    try {
        gameResults = await getAllRecords("results");
    } catch (error) {
        console.error("Não foi possível carregar os resultados.", error);
        resultsMessage.textContent = `Não foi possível carregar os resultados: ${error.message}`;
        gameResults = [];
    }

    renderResults();
}

function renderResults() {
    if (!resultsList) {
        return;
    }

    resultsList.replaceChildren();
    const sortedResults = [...gameResults].sort((first, second) => {
        const firstGrade = first.total > 0 ? first.score / first.total : 0;
        const secondGrade = second.total > 0 ? second.score / second.total : 0;
        if (secondGrade !== firstGrade) {
            return secondGrade - firstGrade;
        }
        return first.nickname.localeCompare(second.nickname, "pt-BR", {
            sensitivity: "base",
        });
    });

    if (sortedResults.length === 0) {
        const emptyItem = document.createElement("li");
        emptyItem.textContent = "Nenhum resultado cadastrado.";
        resultsList.appendChild(emptyItem);
        return;
    }

    sortedResults.forEach((result, index) => {
        const item = document.createElement("li");
        item.className = "quiz-list-item";

        const header = document.createElement("div");
        header.className = "quiz-list-item-header";

        const title = document.createElement("h2");
        title.textContent = `${index + 1}. ${result.nickname}`;

        const deleteButton = document.createElement("button");
        deleteButton.className = "result-delete-button";
        deleteButton.type = "button";
        deleteButton.dataset.resultId = result.id;
        deleteButton.setAttribute("aria-label", `Excluir resultado de ${result.nickname}`);
        deleteButton.title = "Excluir resultado";

        const deleteIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        deleteIcon.setAttribute("viewBox", "0 0 24 24");
        deleteIcon.setAttribute("aria-hidden", "true");
        deleteIcon.setAttribute("focusable", "false");
        const iconPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        iconPath.setAttribute("d", "M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3");
        iconPath.setAttribute("fill", "none");
        iconPath.setAttribute("stroke", "currentColor");
        iconPath.setAttribute("stroke-linecap", "round");
        iconPath.setAttribute("stroke-linejoin", "round");
        iconPath.setAttribute("stroke-width", "1.7");
        deleteIcon.appendChild(iconPath);
        deleteButton.appendChild(deleteIcon);
        header.append(title, deleteButton);

        const details = document.createElement("p");
        details.textContent = `${result.quizTitle} - ${result.score} de ${result.total} pontos`;

        item.append(header, details);
        resultsList.appendChild(item);
    });
}

async function deleteGameResult(resultId) {
    const result = gameResults.find((entry) => entry.id === resultId);
    if (!result) {
        return;
    }

    try {
        await deleteRecord("results", resultId);
        gameResults = gameResults.filter((entry) => entry.id !== resultId);
        resultsMessage.textContent = "";
        renderResults();
    } catch (error) {
        console.error("Não foi possível excluir o resultado.", error);
        resultsMessage.textContent = `Não foi possível excluir o resultado: ${error.message}`;
    }
}

async function saveGameResult() {
    const result = {
        id: createRecordId("result"),
        nickname: activeNickname,
        quizTitle: activeQuiz.title,
        score: gameScore,
        total: activeQuiz.questions.length,
    };

    try {
        await putRecord("results", result);
        gameResults.push(result);
        resultsMessage.textContent = "";
        renderResults();
        return true;
    } catch (error) {
        console.error("Não foi possível salvar o resultado.", error);
        resultsMessage.textContent = `Não foi possível salvar o resultado: ${error.message}`;
        return false;
    }
}

function isValidQuizFile(quiz) {
    return Boolean(
        quiz &&
        typeof quiz.title === "string" &&
        typeof quiz.description === "string" &&
        (quiz.active === undefined || typeof quiz.active === "boolean") &&
        (quiz.timeLimitSeconds === undefined || [0, 10, 15].includes(quiz.timeLimitSeconds)) &&
        Array.isArray(quiz.questions) &&
        quiz.questions.length >= minimumQuestionCount &&
        quiz.questions.every((question) =>
            question &&
            typeof question.question === "string" &&
            Array.isArray(question.answers) &&
            question.answers.length === 4 &&
            question.answers.every((answer) =>
                answer &&
                typeof answer.text === "string" &&
                typeof answer.correct === "boolean"
            ) &&
            question.answers.filter((answer) => answer.correct).length === 1
        )
    );
}

function normalizePublishedQuizFile(data) {
    const quizzes = data && data.schemaVersion === 1 && Array.isArray(data.quizzes)
        ? data.quizzes
        : [data];

    return quizzes.map((quiz) => {
        if (isValidQuizFile(quiz)) {
            return quiz;
        }

        if (
            quiz &&
            typeof quiz.title === "string" &&
            typeof quiz.description === "string" &&
            Array.isArray(quiz.questions) &&
            quiz.questions.every((question) =>
                question &&
                typeof question.text === "string" &&
                Array.isArray(question.options) &&
                question.options.length === 4 &&
                Number.isInteger(question.correctIndex) &&
                question.correctIndex >= 0 &&
                question.correctIndex < question.options.length &&
                question.options.every((option) => typeof option === "string")
            )
        ) {
            const normalizedQuiz = {
                ...quiz,
                questions: quiz.questions.map((question) => ({
                    question: question.text,
                    answers: question.options.map((text, index) => ({
                        text,
                        correct: index === question.correctIndex,
                    })),
                })),
            };

            if (isValidQuizFile(normalizedQuiz)) {
                return normalizedQuiz;
            }
        }

        throw new Error(`O quiz "${quiz && quiz.title ? quiz.title : "sem título"}" tem uma estrutura inválida.`);
    });
}

function fillQuizForm(quiz) {
    quizTitleInput.value = quiz.title;
    quizDescriptionInput.value = quiz.description;
    quizTimeLimitInput.value = String(quiz.timeLimitSeconds === undefined ? 10 : quiz.timeLimitSeconds);
    questionList.replaceChildren();
    questionCount = 0;

    quiz.questions.forEach((question) => {
        addQuestion();
        const questionCard = questionList.lastElementChild;
        questionCard.querySelector('input[name="question"]').value = question.question;

        const answerInputs = questionCard.querySelectorAll('input[name="answer"]');
        const correctInputs = questionCard.querySelectorAll('input[type="radio"]');
        question.answers.forEach((answer, index) => {
            answerInputs[index].value = answer.text;
            correctInputs[index].checked = answer.correct;
        });
    });
}

function resetQuizForm() {
    editingQuizId = null;
    saveQuizButton.textContent = "Salvar";
    cancelEditButton.hidden = true;
    quizForm.reset();
    questionList.replaceChildren();
    questionCount = 0;
    for (let index = 0; index < minimumQuestionCount; index += 1) {
        addQuestion();
    }
}

async function editSavedQuiz(quizId) {
    const savedQuiz = savedQuizzes.find((quiz) => quiz.id === quizId);
    if (!savedQuiz) {
        listMessage.textContent = "Este quiz não está mais na lista salva do navegador.";
        return;
    }

    try {
        fillQuizForm(savedQuiz);
        editingQuizId = savedQuiz.id;
        saveQuizButton.textContent = "Salvar alterações";
        cancelEditButton.hidden = false;
        document.querySelector('a[href="#cadastrar"]').click();
        formMessage.textContent = "Quiz carregado para edição.";
        listMessage.textContent = "";
    } catch (error) {
        console.error("Não foi possível abrir o quiz para edição.", error);
        listMessage.textContent = `Não foi possível abrir o quiz: ${error.message}`;
    }
}

async function loadQuizList() {
    try {
        savedQuizzes = await getAllRecords("quizzes");
        renderQuizList();
        renderAdminQuizList();
    } catch (error) {
        console.error("Não foi possível carregar a lista de quizzes.", error);
        listMessage.textContent = `Não foi possível carregar a lista de quizzes: ${error.message}`;
    }
}

async function loadPublishedQuizzes() {
    const manifestResponse = await fetch(new URL("quizzes/index.json", document.baseURI));
    if (!manifestResponse.ok) {
        throw new Error(`Não foi possível carregar quizzes/index.json (${manifestResponse.status}).`);
    }

    const manifest = await manifestResponse.json();
    if (!manifest || !Array.isArray(manifest.quizzes)) {
        throw new Error("O manifesto quizzes/index.json deve conter uma lista 'quizzes'.");
    }

    const publishedIds = new Set();
    for (const manifestEntry of manifest.quizzes) {
        const fileName = typeof manifestEntry === "string" ? manifestEntry : manifestEntry && manifestEntry.fileName;
        if (typeof fileName !== "string" || !/^[a-zA-Z0-9._-]+\.json$/.test(fileName)) {
            throw new Error(`Nome de arquivo inválido no manifesto: ${fileName}`);
        }

        const quizIds = typeof manifestEntry === "string" ? null : manifestEntry.quizIds;
        if (
            quizIds !== null &&
            (!Array.isArray(quizIds) || quizIds.length === 0 || quizIds.some((quizId) => typeof quizId !== "string"))
        ) {
            throw new Error(`A lista de quizzes para ${fileName} é inválida no manifesto.`);
        }
        const selectedQuizIds = quizIds === null ? null : new Set(quizIds);
        const response = await fetch(new URL(`quizzes/${fileName}`, document.baseURI));
        if (!response.ok) {
            throw new Error(`Não foi possível carregar quizzes/${fileName} (${response.status}).`);
        }

        const quizzes = normalizePublishedQuizFile(await response.json());
        if (selectedQuizIds) {
            const availableQuizIds = new Set(quizzes.map((quiz, index) =>
                typeof quiz.id === "string" ? quiz.id : String(index)
            ));
            const missingQuizIds = Array.from(selectedQuizIds).filter((quizId) => !availableQuizIds.has(quizId));
            if (missingQuizIds.length > 0) {
                throw new Error(`IDs de quiz inexistentes em ${fileName}: ${missingQuizIds.join(", ")}.`);
            }
        }

        for (let index = 0; index < quizzes.length; index += 1) {
            const quiz = quizzes[index];
            const quizFileId = typeof quiz.id === "string" ? quiz.id : String(index);
            if (selectedQuizIds && !selectedQuizIds.has(quizFileId)) {
                continue;
            }

            const id = `published:${fileName}:${quizFileId}`;
            publishedIds.add(id);
            const existingQuiz = await getRecord("quizzes", id);
            if (!existingQuiz || existingQuiz.source === "published") {
                const active = existingQuiz && typeof existingQuiz.active === "boolean"
                    ? existingQuiz.active
                    : true;
                await putRecord("quizzes", {
                    ...quiz,
                    id,
                    system: "X-ObraLiter",
                    source: "published",
                    publishedFileName: fileName,
                    publishedQuizFileId: quizFileId,
                    publishedQuizCount: quizzes.length,
                    active,
                });
            }
        }
    }

    const storedQuizzes = await getAllRecords("quizzes");
    for (const quiz of storedQuizzes) {
        if (quiz.source === "published" && quiz.active !== false && !publishedIds.has(quiz.id)) {
            await deleteRecord("quizzes", quiz.id);
        }
    }
}

async function migrateLegacyResults() {
    const legacyResultsJson = window.localStorage.getItem(legacyResultsKey);
    if (!legacyResultsJson) {
        return;
    }

    const legacyResults = JSON.parse(legacyResultsJson);
    if (!Array.isArray(legacyResults)) {
        throw new Error("Os resultados antigos estão em um formato inválido.");
    }

    for (let index = 0; index < legacyResults.length; index += 1) {
        const result = legacyResults[index];
        if (
            !result ||
            typeof result.nickname !== "string" ||
            typeof result.quizTitle !== "string" ||
            !Number.isFinite(result.score) ||
            !Number.isFinite(result.total)
        ) {
            continue;
        }

        await putRecord("results", {
            ...result,
            id: `legacy-${result.id || index}`,
        });
    }

    window.localStorage.removeItem(legacyResultsKey);
}

async function importQuizFiles(files) {
    let importedCount = 0;
    const errors = [];

    for (const file of files) {
        try {
            const quizzes = normalizePublishedQuizFile(JSON.parse(await file.text()));
            for (const quiz of quizzes) {
                const importedQuiz = {
                    ...quiz,
                    id: typeof quiz.id === "string" ? quiz.id : createRecordId("quiz"),
                    system: "X-ObraLiter",
                    source: "local",
                    active: quiz.active !== false,
                };
                await putRecord("quizzes", importedQuiz);
                importedCount += 1;
            }
        } catch (error) {
            console.error(`Não foi possível importar ${file.name}.`, error);
            errors.push(`${file.name}: ${error.message}`);
        }
    }

    await loadQuizList();
    if (errors.length > 0) {
        shareMessage.textContent = `${importedCount} quiz(es) importado(s). Erros: ${errors.join(" ")}`;
    } else {
        shareMessage.textContent = `${importedCount} quiz(es) importado(s) para este navegador.`;
    }
}

async function initializeApp() {
    try {
        await openDatabase();
        try {
            await migrateLegacyResults();
        } catch (error) {
            console.error("Não foi possível migrar os resultados antigos.", error);
            resultsMessage.textContent = `Não foi possível migrar resultados antigos: ${error.message}`;
        }
        await loadQuizList();
        await loadResults();

        if (window.location.protocol === "http:" || window.location.protocol === "https:") {
            try {
                await loadPublishedQuizzes();
                await loadQuizList();
            } catch (error) {
                console.error("Não foi possível carregar quizzes publicados.", error);
                listMessage.textContent = `Não foi possível carregar quizzes publicados: ${error.message}`;
            }
        }
    } catch (error) {
        console.error("Não foi possível inicializar o banco local.", error);
        listMessage.textContent = `Não foi possível inicializar o banco local: ${error.message}`;
        resultsMessage.textContent = `Não foi possível inicializar o banco local: ${error.message}`;
    }
}

function showPage(targetId) {
    if (gameInProgress && targetId === "jogar") {
        return;
    }

    if (gameInProgress && targetId !== "jogar") {
        gameUi.gameMessage.textContent = "Finalize a resposta atual; não é possível voltar durante o quiz.";
        showPage("jogar");
        return;
    }

    const targetSection = document.getElementById(targetId);
    document.querySelectorAll(".page-section").forEach((section) => {
        section.hidden = section !== targetSection;
    });
    formMessage.textContent = "";

    if (targetId === "listar") {
        renderQuizList();
    } else if (targetId === "admin") {
        renderAdminQuizList();
    } else if (targetId === "resultados") {
        loadResults();
    } else if (targetId === "jogar" && !gameInProgress) {
        gameUi.gamePanel.hidden = true;
        gameUi.gameMessage.textContent = "";
    }
}

function renderGameQuestion() {
    const question = activeQuiz.questions[gameQuestionIndex];
    const timeLimitSeconds = activeQuiz.timeLimitSeconds === undefined ? 10 : activeQuiz.timeLimitSeconds;
    selectedGameAnswer = null;
    answerResolved = false;
    remainingSeconds = timeLimitSeconds;
    clearTimeout(answerAdvanceTimer);
    clearInterval(gameTimer);

    gameUi.progress.textContent = `Pergunta ${gameQuestionIndex + 1} de ${activeQuiz.questions.length}`;
    gameUi.progress.hidden = false;
    gameUi.timer.textContent = timeLimitSeconds > 0 ? `Tempo restante: ${remainingSeconds}s` : "";
    gameUi.timer.hidden = timeLimitSeconds === 0;
    gameUi.question.textContent = question.question;
    gameUi.question.hidden = false;
    gameUi.answers.replaceChildren();
    gameUi.answers.hidden = false;
    gameUi.result.hidden = true;
    gameUi.cancelGameButton.hidden = false;
    gameUi.restartButton.hidden = true;
    gameUi.chooseQuizButton.hidden = true;

    question.answers.forEach((answer, index) => {
        const answerButton = document.createElement("button");
        answerButton.className = "button button-secondary btn";
        answerButton.type = "button";
        answerButton.textContent = answer.text;
        answerButton.setAttribute("aria-pressed", "false");
        answerButton.addEventListener("click", () => {
            if (answerButton.disabled) {
                return;
            }
            selectedGameAnswer = index;
            answerResolved = true;
            clearInterval(gameTimer);
            gameUi.answers.querySelectorAll("button").forEach((button, buttonIndex) => {
                button.disabled = true;
                button.setAttribute("aria-pressed", String(buttonIndex === index));

                if (question.answers[buttonIndex].correct) {
                    button.className = "button answer-correct btn";
                } else if (buttonIndex === index) {
                    button.className = "button answer-wrong btn";
                } else {
                    button.className = "button button-secondary btn";
                }
            });
            scheduleAnswerAdvance();
        });
        gameUi.answers.appendChild(answerButton);
    });

    if (timeLimitSeconds === 0) {
        return;
    }

    gameTimer = window.setInterval(() => {
        remainingSeconds -= 1;
        gameUi.timer.textContent = `Tempo restante: ${Math.max(remainingSeconds, 0)}s`;

        if (remainingSeconds <= 0) {
            clearInterval(gameTimer);
            selectedGameAnswer = null;
            answerResolved = true;
            gameUi.answers.querySelectorAll("button").forEach((button, buttonIndex) => {
                button.disabled = true;
                button.className = question.answers[buttonIndex].correct
                    ? "button answer-correct btn"
                    : "button button-secondary btn";
                button.setAttribute("aria-pressed", "false");
            });
            gameUi.timer.textContent = "Tempo encerrado";
            scheduleAnswerAdvance();
        }
    }, 1000);
}

function startQuizGame(quiz) {
    activeQuiz = quiz;
    gameQuestionIndex = 0;
    gameScore = 0;
    gameInProgress = true;
    clearTimeout(answerAdvanceTimer);
    clearInterval(gameTimer);
    gameUi.gamePanel.hidden = false;
    gameUi.gameMessage.textContent = "";
    gameUi.gameTitle.textContent = quiz.title;
    gameUi.gameDescription.textContent = quiz.description;
    renderGameQuestion();
}

async function finishQuizGame() {
    clearInterval(gameTimer);
    clearTimeout(answerAdvanceTimer);
    gameInProgress = false;
    gameUi.progress.hidden = true;
    gameUi.question.hidden = true;
    gameUi.timer.hidden = true;
    gameUi.answers.hidden = true;
    gameUi.cancelGameButton.hidden = true;
    gameUi.result.textContent = `${activeNickname}, você acertou ${gameScore} de ${activeQuiz.questions.length} perguntas.`;
    gameUi.result.hidden = false;
    gameUi.restartButton.hidden = false;
    gameUi.chooseQuizButton.hidden = false;
    const resultSaved = await saveGameResult();
    gameUi.reportText.textContent = resultSaved
        ? `${activeNickname}: ${gameScore} de ${activeQuiz.questions.length} acertos.`
        : `${activeNickname}: ${gameScore} de ${activeQuiz.questions.length} acertos. O resultado não pôde ser salvo neste navegador.`;
    gameUi.modal.hidden = false;
}

function scheduleAnswerAdvance() {
    clearTimeout(answerAdvanceTimer);
    answerAdvanceTimer = window.setTimeout(() => {
        advanceQuizGame();
    }, answerFeedbackDelay);
}

function advanceQuizGame() {
    clearInterval(gameTimer);
    clearTimeout(answerAdvanceTimer);
    if (!answerResolved) {
        return;
    }

    if (selectedGameAnswer !== null && activeQuiz.questions[gameQuestionIndex].answers[selectedGameAnswer].correct) {
        gameScore += 1;
    }
    gameQuestionIndex += 1;

    if (gameQuestionIndex === activeQuiz.questions.length) {
        finishQuizGame();
    } else {
        renderGameQuestion();
    }
}

async function loadQuizForGame(quizId) {
    const savedQuiz = savedQuizzes.find((quiz) => quiz.id === quizId);
    if (!savedQuiz) {
        gameUi.gameMessage.textContent = "Este quiz não está mais na lista salva do navegador.";
        listMessage.textContent = gameUi.gameMessage.textContent;
        return;
    }

    try {
        const nickname = window.prompt("Digite seu nickname para iniciar o quiz:");
        if (nickname === null) {
            listMessage.textContent = "Início cancelado.";
            return;
        }

        activeNickname = nickname.trim();
        if (!activeNickname) {
            listMessage.textContent = "Informe um nickname para iniciar o quiz.";
            return;
        }

        const quiz = await getRecord("quizzes", quizId);
        if (!isValidQuizFile(quiz)) {
            throw new Error("O quiz salvo está inválido ou não contém os campos esperados.");
        }

        showPage("jogar");
        startQuizGame(quiz);
    } catch (error) {
        console.error("Não foi possível abrir o quiz para jogar.", error);
        gameUi.gameMessage.textContent = `Não foi possível abrir o quiz: ${error.message}`;
        listMessage.textContent = gameUi.gameMessage.textContent;
    }
}

document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
        const targetId = link.getAttribute("href").slice(1);
        const targetSection = document.getElementById(targetId);

        if (!targetSection || !targetSection.classList.contains("page-section")) {
            return;
        }

        event.preventDefault();
        showPage(targetId);
    });
});

document.getElementById("addQuestion").addEventListener("click", () => {
    addQuestion();
    formMessage.textContent = "";
});

quizList.addEventListener("click", (event) => {
    const playButton = event.target.closest("button[data-play-quiz-id]");
    if (playButton) {
        loadQuizForGame(playButton.dataset.playQuizId);
        return;
    }

    const editButton = event.target.closest("button[data-quiz-id]");
    if (editButton) {
        editSavedQuiz(editButton.dataset.quizId);
    }
});

importQuizButton.addEventListener("click", () => quizImportInput.click());
quizImportInput.addEventListener("change", async () => {
    if (quizImportInput.files.length > 0) {
        await importQuizFiles(Array.from(quizImportInput.files));
        quizImportInput.value = "";
    }
});

adminLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = document.getElementById("adminUsername").value.trim();
    const password = document.getElementById("adminLoginPassword").value;
    const submitButton = adminLoginForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    adminLoginMessage.textContent = "";

    try {
        if (username !== "Admin" || !(await verifyAdminPassword(password))) {
            adminLoginMessage.textContent = "Usuário ou senha incorretos.";
            return;
        }

        adminLoginForm.reset();
        setAdminAuthenticated(true);
    } catch (error) {
        console.error("Não foi possível verificar o acesso administrativo.", error);
        adminLoginMessage.textContent = `Não foi possível verificar o acesso: ${error.message}`;
    } finally {
        submitButton.disabled = false;
    }
});

document.getElementById("exportActiveManifest").addEventListener("click", downloadActiveManifest);
document.getElementById("changeAdminPassword").addEventListener("click", () => {
    adminPasswordModal.hidden = false;
    adminCurrentPasswordInput.focus();
});
document.getElementById("cancelAdminPasswordChange").addEventListener("click", closeAdminPasswordModal);
document.getElementById("adminLogout").addEventListener("click", () => setAdminAuthenticated(false));
adminPasswordModal.addEventListener("click", (event) => {
    if (event.target === adminPasswordModal) {
        closeAdminPasswordModal();
    }
});

adminPasswordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!adminPasswordForm.reportValidity()) {
        return;
    }

    const currentPassword = adminCurrentPasswordInput.value;
    const newPassword = adminNewPasswordInput.value;
    if (newPassword !== adminConfirmPasswordInput.value) {
        adminPasswordMessage.textContent = "A confirmação não corresponde à nova senha.";
        return;
    }

    try {
        if (!(await verifyAdminPassword(currentPassword))) {
            adminPasswordMessage.textContent = "A senha atual está incorreta.";
            return;
        }

        const verifier = await createAdminPasswordVerifier(newPassword);
        window.localStorage.setItem(adminPasswordStorageKey, JSON.stringify(verifier));
        closeAdminPasswordModal();
        adminMessage.textContent = "Senha alterada neste navegador.";
    } catch (error) {
        console.error("Não foi possível alterar a senha do Admin.", error);
        adminPasswordMessage.textContent = `Não foi possível alterar a senha: ${error.message}`;
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !adminPasswordModal.hidden) {
        closeAdminPasswordModal();
    }
});

resultsList.addEventListener("click", (event) => {
    const deleteButton = event.target.closest("button[data-result-id]");
    if (deleteButton) {
        deleteGameResult(deleteButton.dataset.resultId);
    }
});

gameUi.cancelGameButton.addEventListener("click", () => {
    clearInterval(gameTimer);
    clearTimeout(answerAdvanceTimer);
    gameInProgress = false;
    gameUi.modal.hidden = true;
    gameUi.gamePanel.hidden = true;
    listMessage.textContent = "Quiz cancelado. Nenhum resultado foi registrado.";
    showPage("listar");
});
gameUi.restartButton.addEventListener("click", () => startQuizGame(activeQuiz));
gameUi.confirmButton.addEventListener("click", () => {
    gameUi.modal.hidden = true;
    showPage("resultados");
});
gameUi.chooseQuizButton.addEventListener("click", () => {
    clearTimeout(answerAdvanceTimer);
    clearInterval(gameTimer);
    gameInProgress = false;
    gameUi.gamePanel.hidden = true;
    showPage("listar");
});

cancelEditButton.addEventListener("click", () => {
    resetQuizForm();
    formMessage.textContent = "Edição cancelada.";
});

quizForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!quizForm.reportValidity()) {
        return;
    }

    const questions = Array.from(questionList.querySelectorAll(".question-card")).map((card) => {
        const correctAnswer = card.querySelector('input[type="radio"]:checked');
        const answers = Array.from(card.querySelectorAll('input[name="answer"]'));

        return {
            question: card.querySelector('input[name="question"]').value.trim(),
            answers: answers.map((answer, index) => ({
                text: answer.value.trim(),
                correct: index === Number(correctAnswer.value),
            })),
        };
    });

    const title = quizTitleInput.value.trim();
    const description = quizDescriptionInput.value.trim();
    const wasEditing = editingQuizId !== null;
    const existingQuiz = wasEditing
        ? savedQuizzes.find((savedQuiz) => savedQuiz.id === editingQuizId)
        : null;
    const quiz = {
        id: editingQuizId || createRecordId("quiz"),
        system: "X-ObraLiter",
        title,
        description,
        timeLimitSeconds: Number(quizTimeLimitInput.value),
        questions,
        source: "local",
        active: existingQuiz ? existingQuiz.active !== false : true,
    };

    try {
        await putRecord("quizzes", quiz);
        const existingQuizIndex = savedQuizzes.findIndex((savedQuiz) => savedQuiz.id === quiz.id);
        if (existingQuizIndex === -1) {
            savedQuizzes.push(quiz);
        } else {
            savedQuizzes[existingQuizIndex] = quiz;
        }
        renderQuizList();

        resetQuizForm();
        formMessage.textContent = "";
        listMessage.textContent = wasEditing ? "Alterações salvas com sucesso." : "Quiz cadastrado com sucesso.";
        showPage("listar");
        window.alert(listMessage.textContent);
    } catch (error) {
        console.error("Não foi possível salvar o quiz.", error);
        formMessage.textContent = `Não foi possível salvar o quiz: ${error.message}`;
        window.alert(formMessage.textContent);
    }
});

for (let index = 0; index < minimumQuestionCount; index += 1) {
    addQuestion();
}

themeToggleInput.addEventListener("change", () => {
    const isDark = themeToggleInput.checked;
    setTheme(isDark);
    saveThemePreference(isDark);
});
setTheme(loadThemePreference());

initializeApp();
