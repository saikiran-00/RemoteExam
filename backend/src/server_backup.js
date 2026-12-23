const express = require("express")
const cors = require("cors")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const fs = require("fs")
const path = require("path")

const app = express()

const PORT = 5000

const JWT_SECRET =
  process.env.JWT_SECRET ||
  "REMOTE_EXAM_DEVELOPMENT_SECRET_CHANGE_IN_PRODUCTION"

const DATA_DIR = path.join(__dirname, "..", "data")
const DATABASE_FILE = path.join(DATA_DIR, "database.json")

app.use(cors())
app.use(express.json())

/* =========================================================
   DATABASE
========================================================= */

function createEmptyDatabase() {
  return {
    students: [],
    exams: [],
    questions: [],
    submissions: [],
    attempts: []
  }
}

function ensureDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
  }

  if (!fs.existsSync(DATABASE_FILE)) {
    fs.writeFileSync(
      DATABASE_FILE,
      JSON.stringify(createEmptyDatabase(), null, 2)
    )
  }
}

function readDatabase() {
  ensureDatabase()

  try {
    const data = fs.readFileSync(
      DATABASE_FILE,
      "utf8"
    )

    const database = JSON.parse(data)

    database.students = Array.isArray(database.students)
      ? database.students
      : []

    database.exams = Array.isArray(database.exams)
      ? database.exams
      : []

    database.questions = Array.isArray(database.questions)
      ? database.questions
      : []

    database.submissions = Array.isArray(database.submissions)
      ? database.submissions
      : []

    database.attempts = Array.isArray(database.attempts)
      ? database.attempts
      : []

    return database
  } catch (error) {
    console.error("Database read error:", error)

    const database = createEmptyDatabase()

    fs.writeFileSync(
      DATABASE_FILE,
      JSON.stringify(database, null, 2)
    )

    return database
  }
}

function writeDatabase(database) {
  ensureDatabase()

  fs.writeFileSync(
    DATABASE_FILE,
    JSON.stringify(database, null, 2)
  )
}

/* =========================================================
   DATE HELPERS
========================================================= */

function safeDate(value) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return null
  }

  return date
}

function safeIsoDate(value) {
  const date = safeDate(value)

  if (!date) {
    return null
  }

  return date.toISOString()
}

/* =========================================================
   DEVELOPMENT SEED
========================================================= */

async function seedDatabase() {
  const database = readDatabase()

  let changed = false

  /* -------------------------------------------------------
     STUDENT
  ------------------------------------------------------- */

  let student = database.students.find(
    (item) => item.id === "STUDENT001"
  )

  if (!student) {
    student = {
      id: "STUDENT001",
      name: "Demo Student",
      email: "student@remoteexam.local",
      passwordHash: await bcrypt.hash(
        "123456",
        10
      ),
      role: "student",
      status: "active",
      createdAt: new Date().toISOString()
    }

    database.students.push(student)

    changed = true
  } else {
    if (
      typeof student.passwordHash !== "string" ||
      student.passwordHash.length === 0
    ) {
      student.passwordHash =
        await bcrypt.hash("123456", 10)

      changed = true
    }

    if (!student.role) {
      student.role = "student"
      changed = true
    }

    if (!student.status) {
      student.status = "active"
      changed = true
    }

    if (!student.name) {
      student.name = "Demo Student"
      changed = true
    }
  }

  /* -------------------------------------------------------
     ADMIN
  ------------------------------------------------------- */

  let admin = database.students.find(
    (item) => item.id === "ADMIN001"
  )

  if (!admin) {
    admin = {
      id: "ADMIN001",
      name: "Administrator",
      email: "admin@remoteexam.local",
      passwordHash: await bcrypt.hash(
        "Admin@123",
        10
      ),
      role: "admin",
      status: "active",
      createdAt: new Date().toISOString()
    }

    database.students.push(admin)

    changed = true
  } else {
    if (
      typeof admin.passwordHash !== "string" ||
      admin.passwordHash.length === 0
    ) {
      admin.passwordHash =
        await bcrypt.hash("Admin@123", 10)

      changed = true
    }

    admin.role = "admin"

    if (!admin.status) {
      admin.status = "active"
      changed = true
    }

    if (!admin.name) {
      admin.name = "Administrator"
      changed = true
    }
  }

  /* -------------------------------------------------------
     DEMO EXAM
  ------------------------------------------------------- */

  let exam = database.exams.find(
    (item) => item.id === "CSE001"
  )

  if (!exam) {
    exam = {
      id: "CSE001",
      title: "CSE Fundamentals",
      description:
        "Test your fundamental knowledge of computer science concepts.",
      durationMinutes: 60,
      type: "MCQ",
      status: "published",
      disabled: false,
      createdAt: new Date().toISOString()
    }

    database.exams.push(exam)

    changed = true
  } else {
    if (
      !Number.isFinite(
        Number(exam.durationMinutes)
      ) ||
      Number(exam.durationMinutes) <= 0
    ) {
      exam.durationMinutes = 60
      changed = true
    }

    if (!exam.status) {
      exam.status = "published"
      changed = true
    }

    if (exam.disabled === undefined) {
      exam.disabled = false
      changed = true
    }
  }

  /* -------------------------------------------------------
     DEMO QUESTIONS
  ------------------------------------------------------- */

  const existingQuestions =
    database.questions.filter(
      (question) =>
        question.examId === "CSE001"
    )

  if (existingQuestions.length === 0) {
    database.questions.push(
      {
        id: "Q001",
        examId: "CSE001",
        question:
          "Which data structure follows the LIFO principle?",
        options: [
          "Queue",
          "Stack",
          "Linked List",
          "Tree"
        ],
        answer: "Stack"
      },
      {
        id: "Q002",
        examId: "CSE001",
        question:
          "Which language is primarily used for Android development?",
        options: [
          "Java",
          "HTML",
          "SQL",
          "CSS"
        ],
        answer: "Java"
      },
      {
        id: "Q003",
        examId: "CSE001",
        question:
          "What does CPU stand for?",
        options: [
          "Central Processing Unit",
          "Computer Personal Unit",
          "Central Program Utility",
          "Control Processing User"
        ],
        answer:
          "Central Processing Unit"
      },
      {
        id: "Q004",
        examId: "CSE001",
        question:
          "Which of the following is a database management system?",
        options: [
          "MySQL",
          "HTML",
          "CSS",
          "JavaScript"
        ],
        answer: "MySQL"
      },
      {
        id: "Q005",
        examId: "CSE001",
        question:
          "Which protocol is commonly used to access web pages?",
        options: [
          "HTTP",
          "FTP",
          "SMTP",
          "SSH"
        ],
        answer: "HTTP"
      }
    )

    changed = true
  }

  if (changed) {
    writeDatabase(database)
  }
}

/* =========================================================
   AUTHENTICATION
========================================================= */

function generateToken(student) {
  return jwt.sign(
    {
      studentId: student.id,
      name: student.name,
      role: student.role
    },
    JWT_SECRET,
    {
      expiresIn: "8h"
    }
  )
}

function authenticateToken(req, res, next) {
  const authHeader =
    req.headers.authorization

  if (!authHeader) {
    return res.status(401).json({
      message:
        "Authentication token required."
    })
  }

  const parts = authHeader.split(" ")

  if (
    parts.length !== 2 ||
    parts[0] !== "Bearer"
  ) {
    return res.status(401).json({
      message:
        "Invalid authorization format."
    })
  }

  try {
    const decoded = jwt.verify(
      parts[1],
      JWT_SECRET
    )

    req.user = decoded
    req.student = decoded

    next()
  } catch (error) {
    return res.status(401).json({
      message:
        "Invalid or expired token."
    })
  }
}

function requireAdmin(req, res, next) {
  if (
    !req.user ||
    req.user.role !== "admin"
  ) {
    return res.status(403).json({
      message:
        "Administrator access required."
    })
  }

  next()
}

/* =========================================================
   HEALTH
========================================================= */

app.get("/", (req, res) => {
  res.json({
    message:
      "RemoteExam backend is running.",
    status: "OK"
  })
})

/* =========================================================
   LOGIN
========================================================= */

app.post(
  "/api/login",
  async (req, res) => {
    try {
      const {
        studentId,
        password
      } = req.body

      if (!studentId || !password) {
        return res.status(400).json({
          message:
            "Student/Admin ID and password are required."
        })
      }

      const database = readDatabase()

      const student =
        database.students.find(
          (item) =>
            String(item.id).toUpperCase() ===
            String(studentId).toUpperCase()
        )

      if (!student) {
        return res.status(401).json({
          message:
            "Invalid student ID or password."
        })
      }

      if (
        student.status === "disabled"
      ) {
        return res.status(403).json({
          message:
            "This account has been disabled."
        })
      }

      if (
        typeof student.passwordHash !==
          "string" ||
        student.passwordHash.length === 0
      ) {
        return res.status(500).json({
          message:
            "Account password is not configured correctly."
        })
      }

      const passwordMatches =
        await bcrypt.compare(
          String(password),
          student.passwordHash
        )

      if (!passwordMatches) {
        return res.status(401).json({
          message:
            "Invalid student ID or password."
        })
      }

      const token =
        generateToken(student)

      return res.json({
        message:
          "Login successful.",
        token,
        student: {
          id: student.id,
          name: student.name,
          email: student.email,
          role: student.role
        }
      })
    } catch (error) {
      console.error(
        "Login error:",
        error
      )

      return res.status(500).json({
        message: "Login failed."
      })
    }
  }
)

/* =========================================================
   STUDENT EXAMS
========================================================= */

app.get(
  "/api/exams",
  authenticateToken,
  (req, res) => {
    const database = readDatabase()

    const exams =
      database.exams
        .filter(
          (exam) =>
            exam.status ===
              "published" &&
            exam.disabled !== true
        )
        .map((exam) => ({
          ...exam,
          durationMinutes:
            Number(
              exam.durationMinutes
            ),
          questionCount:
            database.questions.filter(
              (question) =>
                question.examId ===
                exam.id
            ).length
        }))

    res.json(exams)
  }
)

/* =========================================================
   START / RESUME EXAM
========================================================= */

app.post(
  "/api/exams/:examId/start",
  authenticateToken,
  (req, res) => {
    try {
      const database =
        readDatabase()

      const exam =
        database.exams.find(
          (item) =>
            item.id ===
            req.params.examId
        )

      if (
        !exam ||
        exam.status !==
          "published" ||
        exam.disabled === true
      ) {
        return res.status(404).json({
          message:
            "Exam not available."
        })
      }

      /*
        IMPORTANT:
        Always convert duration to a number.
      */

      const durationMinutes =
        Number(
          exam.durationMinutes
        )

      if (
        !Number.isFinite(
          durationMinutes
        ) ||
        durationMinutes <= 0 ||
        durationMinutes > 1440
      ) {
        return res.status(400).json({
          message:
            "This examination has an invalid duration. Please ask the administrator to edit the exam duration."
        })
      }

      const now = Date.now()

      /*
        Resume existing active attempt.
      */

      let attempt =
        database.attempts.find(
          (item) =>
            item.examId ===
              exam.id &&
            item.studentId ===
              req.user.studentId &&
            item.status ===
              "active"
        )

      if (attempt) {
        const existingExpiry =
          safeDate(
            attempt.expiresAt
          )

        if (!existingExpiry) {
          /*
            Repair an old/corrupt attempt.
          */

          const repairStart =
            safeDate(
              attempt.startedAt
            ) || new Date()

          const repairExpiry =
            new Date(
              repairStart.getTime() +
                durationMinutes *
                  60 *
                  1000
            )

          attempt.startedAt =
            repairStart.toISOString()

          attempt.expiresAt =
            repairExpiry.toISOString()

          attempt.status =
            "active"

          writeDatabase(database)

          return res.json({
            attemptId:
              attempt.id,
            startedAt:
              attempt.startedAt,
            expiresAt:
              attempt.expiresAt,
            resumed: true
          })
        }

        if (
          now >=
          existingExpiry.getTime()
        ) {
          attempt.status =
            "auto_submitted"

          attempt.submittedAt =
            new Date().toISOString()

          writeDatabase(database)

          return res.status(400).json({
            message:
              "Your exam time has expired."
          })
        }

        return res.json({
          attemptId:
            attempt.id,
          startedAt:
            attempt.startedAt,
          expiresAt:
            attempt.expiresAt,
          resumed: true
        })
      }

      /*
        Create a completely new attempt.
      */

      const startedAt =
        new Date()

      const expiresAt =
        new Date(
          startedAt.getTime() +
            durationMinutes *
              60 *
              1000
        )

      /*
        Final safety check.
      */

      if (
        Number.isNaN(
          startedAt.getTime()
        ) ||
        Number.isNaN(
          expiresAt.getTime()
        )
      ) {
        return res.status(500).json({
          message:
            "Unable to create a valid examination timer."
        })
      }

      attempt = {
        id:
          `ATTEMPT-${Date.now()}`,
        examId: exam.id,
        studentId:
          req.user.studentId,
        startedAt:
          startedAt.toISOString(),
        expiresAt:
          expiresAt.toISOString(),
        status: "active",
        answers: {}
      }

      database.attempts.push(
        attempt
      )

      writeDatabase(database)

      return res.json({
        attemptId:
          attempt.id,
        startedAt:
          attempt.startedAt,
        expiresAt:
          attempt.expiresAt,
        resumed: false
      })
    } catch (error) {
      console.error(
        "Start exam error:",
        error
      )

      return res.status(500).json({
        message:
          "Unable to start examination."
      })
    }
  }
)

/* =========================================================
   GET QUESTIONS
========================================================= */

app.get(
  "/api/exams/:examId/questions",
  authenticateToken,
  (req, res) => {
    const database =
      readDatabase()

    const exam =
      database.exams.find(
        (item) =>
          item.id ===
          req.params.examId
      )

    if (
      !exam ||
      exam.status !==
        "published" ||
      exam.disabled === true
    ) {
      return res.status(404).json({
        message:
          "Exam not available."
      })
    }

    const questions =
      database.questions
        .filter(
          (question) =>
            question.examId ===
            req.params.examId
        )
        .map((question) => ({
          id: question.id,
          question:
            question.question,
          options:
            question.options
        }))

    res.json(questions)
  }
)

/* =========================================================
   SUBMIT EXAM
========================================================= */

app.post(
  "/api/exams/:examId/submit",
  authenticateToken,
  (req, res) => {
    try {
      const database =
        readDatabase()

      const {
        attemptId,
        answers = {}
      } = req.body

      const attempt =
        database.attempts.find(
          (item) =>
            item.id ===
              attemptId &&
            item.examId ===
              req.params.examId &&
            item.studentId ===
              req.user.studentId
        )

      if (!attempt) {
        return res.status(404).json({
          message:
            "Exam attempt not found."
        })
      }

      if (
        attempt.status ===
          "submitted" ||
        attempt.status ===
          "auto_submitted"
      ) {
        return res.status(400).json({
          message:
            "This exam has already been submitted."
        })
      }

      const expiry =
        safeDate(
          attempt.expiresAt
        )

      if (!expiry) {
        return res.status(500).json({
          message:
            "This examination has an invalid timer."
        })
      }

      const expired =
        Date.now() >=
        expiry.getTime()

      const questions =
        database.questions.filter(
          (question) =>
            question.examId ===
            req.params.examId
        )

      let score = 0

      const detailedAnswers =
        questions.map(
          (question) => {
            const selectedAnswer =
              answers[
                question.id
              ] ?? null

            const correct =
              selectedAnswer ===
              question.answer

            if (correct) {
              score++
            }

            return {
              questionId:
                question.id,
              question:
                question.question,
              selectedAnswer,
              correctAnswer:
                question.answer,
              correct
            }
          }
        )

      const submittedAt =
        new Date()

      attempt.answers =
        answers

      attempt.submittedAt =
        submittedAt.toISOString()

      attempt.status =
        expired
          ? "auto_submitted"
          : "submitted"

      const totalQuestions =
        questions.length

      const percentage =
        totalQuestions > 0
          ? Math.round(
              (score /
                totalQuestions) *
                100
            )
          : 0

      const submission = {
        id:
          `SUB-${Date.now()}`,
        attemptId:
          attempt.id,
        examId:
          req.params.examId,
        studentId:
          req.user.studentId,
        score,
        totalQuestions,
        percentage,
        submittedAt:
          attempt.submittedAt,
        autoSubmitted:
          expired,
        answers:
          detailedAnswers
      }

      database.submissions.push(
        submission
      )

      writeDatabase(database)

      res.json({
        message: expired
          ? "Exam automatically submitted because the time expired."
          : "Exam submitted successfully.",
        result: {
          submissionId:
            submission.id,
          attemptId:
            submission.attemptId,
          examId:
            submission.examId,
          score,
          totalQuestions,
          percentage,
          submittedAt:
            submission.submittedAt,
          autoSubmitted:
            expired,
          answers:
            detailedAnswers
        }
      })
    } catch (error) {
      console.error(
        "Submit exam error:",
        error
      )

      res.status(500).json({
        message:
          "Unable to submit examination."
      })
    }
  }
)

/* =========================================================
   STUDENT RESULTS
========================================================= */

app.get(
  "/api/results",
  authenticateToken,
  (req, res) => {
    const database =
      readDatabase()

    const results =
      database.submissions
        .filter(
          (submission) =>
            submission.studentId ===
            req.user.studentId
        )
        .map(
          (submission) => {
            const exam =
              database.exams.find(
                (item) =>
                  item.id ===
                  submission.examId
              )

            return {
              ...submission,
              examTitle:
                exam?.title ||
                submission.examId
            }
          }
        )
        .sort(
          (a, b) =>
            new Date(
              b.submittedAt
            ) -
            new Date(
              a.submittedAt
            )
        )

    res.json(results)
  }
)

/* =========================================================
   ADMIN DASHBOARD
========================================================= */

app.get(
  "/api/admin/dashboard",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const students =
      database.students.filter(
        (student) =>
          student.role ===
          "student"
      )

    const activeStudents =
      students.filter(
        (student) =>
          student.status !==
          "disabled"
      )

    const exams =
      database.exams

    const publishedExams =
      exams.filter(
        (exam) =>
          exam.status ===
            "published" &&
          exam.disabled !== true
      )

    const draftExams =
      exams.filter(
        (exam) =>
          exam.status ===
            "draft" &&
          exam.disabled !== true
      )

    const disabledExams =
      exams.filter(
        (exam) =>
          exam.disabled === true
      )

    res.json({
      totalStudents:
        students.length,
      activeStudents:
        activeStudents.length,
      totalExams:
        exams.length,
      publishedExams:
        publishedExams.length,
      draftExams:
        draftExams.length,
      disabledExams:
        disabledExams.length,
      totalResults:
        database.submissions.length
    })
  }
)

/* =========================================================
   ADMIN EXAMS
========================================================= */

app.get(
  "/api/admin/exams",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const exams =
      database.exams.map(
        (exam) => ({
          ...exam,
          durationMinutes:
            Number(
              exam.durationMinutes
            ),
          questionCount:
            database.questions.filter(
              (question) =>
                question.examId ===
                exam.id
            ).length,
          resultCount:
            database.submissions.filter(
              (submission) =>
                submission.examId ===
                exam.id
            ).length
        })
      )

    res.json(exams)
  }
)

/* =========================================================
   CREATE EXAM
========================================================= */

app.post(
  "/api/admin/exams",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    try {
      const {
        title,
        description = "",
        durationMinutes = 60,
        type = "MCQ"
      } = req.body

      if (
        !title ||
        !String(title).trim()
      ) {
        return res.status(400).json({
          message:
            "Exam title is required."
        })
      }

      const duration =
        Number(durationMinutes)

      if (
        !Number.isFinite(
          duration
        ) ||
        duration <= 0 ||
        duration > 1440
      ) {
        return res.status(400).json({
          message:
            "Exam duration must be between 1 and 1440 minutes."
        })
      }

      const database =
        readDatabase()

      const exam = {
        id:
          `EXAM-${Date.now()}`,
        title:
          String(title).trim(),
        description:
          String(description),
        durationMinutes:
          duration,
        type,
        status: "draft",
        disabled: false,
        createdAt:
          new Date().toISOString()
      }

      database.exams.push(
        exam
      )

      writeDatabase(database)

      res.status(201).json(
        exam
      )
    } catch (error) {
      console.error(
        "Create exam error:",
        error
      )

      res.status(500).json({
        message:
          "Failed to create exam."
      })
    }
  }
)

/* =========================================================
   ADMIN QUESTIONS
========================================================= */

app.get(
  "/api/admin/exams/:examId/questions",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const exam =
      database.exams.find(
        (item) =>
          item.id ===
          req.params.examId
      )

    if (!exam) {
      return res.status(404).json({
        message:
          "Exam not found."
      })
    }

    const questions =
      database.questions.filter(
        (question) =>
          question.examId ===
          req.params.examId
      )

    res.json(questions)
  }
)

app.post(
  "/api/admin/exams/:examId/questions",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const {
      question,
      options,
      answer
    } = req.body

    const database =
      readDatabase()

    const exam =
      database.exams.find(
        (item) =>
          item.id ===
          req.params.examId
      )

    if (!exam) {
      return res.status(404).json({
        message:
          "Exam not found."
      })
    }

    if (
      !question ||
      !Array.isArray(
        options
      ) ||
      options.length < 2 ||
      !answer
    ) {
      return res.status(400).json({
        message:
          "Question, options and correct answer are required."
      })
    }

    if (!options.includes(answer)) {
      return res.status(400).json({
        message:
          "Correct answer must match one of the options."
      })
    }

    const newQuestion = {
      id:
        `Q-${Date.now()}`,
      examId:
        req.params.examId,
      question,
      options,
      answer
    }

    database.questions.push(
      newQuestion
    )

    writeDatabase(database)

    res.status(201).json(
      newQuestion
    )
  }
)

/* =========================================================
   UPDATE QUESTION
========================================================= */

app.patch(
  "/api/admin/questions/:questionId",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const question =
      database.questions.find(
        (item) =>
          item.id ===
          req.params.questionId
      )

    if (!question) {
      return res.status(404).json({
        message:
          "Question not found."
      })
    }

    const {
      question: questionText,
      options,
      answer
    } = req.body

    if (
      questionText !== undefined
    ) {
      question.question =
        String(
          questionText
        )
    }

    if (Array.isArray(options)) {
      if (options.length < 2) {
        return res.status(400).json({
          message:
            "At least two options are required."
        })
      }

      question.options =
        options
    }

    if (
      answer !== undefined
    ) {
      if (
        !question.options.includes(
          answer
        )
      ) {
        return res.status(400).json({
          message:
            "Correct answer must match one of the options."
        })
      }

      question.answer =
        answer
    }

    writeDatabase(database)

    res.json(question)
  }
)

/* =========================================================
   DELETE QUESTION
========================================================= */

app.delete(
  "/api/admin/questions/:questionId",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const index =
      database.questions.findIndex(
        (question) =>
          question.id ===
          req.params.questionId
      )

    if (index === -1) {
      return res.status(404).json({
        message:
          "Question not found."
      })
    }

    database.questions.splice(
      index,
      1
    )

    writeDatabase(database)

    res.json({
      message:
        "Question deleted successfully."
    })
  }
)

/* =========================================================
   PUBLISH EXAM
========================================================= */

app.patch(
  "/api/admin/exams/:examId/publish",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const exam =
      database.exams.find(
        (item) =>
          item.id ===
          req.params.examId
      )

    if (!exam) {
      return res.status(404).json({
        message:
          "Exam not found."
      })
    }

    const questionCount =
      database.questions.filter(
        (question) =>
          question.examId ===
          exam.id
      ).length

    if (
      questionCount === 0
    ) {
      return res.status(400).json({
        message:
          "Add at least one question before publishing."
      })
    }

    exam.status =
      "published"

    exam.disabled =
      false

    exam.publishedAt =
      new Date().toISOString()

    writeDatabase(database)

    res.json(exam)
  }
)

/* =========================================================
   ENABLE / DISABLE EXAM
========================================================= */

app.patch(
  "/api/admin/exams/:examId/status",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const exam =
      database.exams.find(
        (item) =>
          item.id ===
          req.params.examId
      )

    if (!exam) {
      return res.status(404).json({
        message:
          "Exam not found."
      })
    }

    const {
      disabled
    } = req.body

    exam.disabled =
      Boolean(disabled)

    writeDatabase(database)

    res.json({
      message:
        exam.disabled
          ? "Exam disabled successfully."
          : "Exam enabled successfully.",
      exam
    })
  }
)

/* =========================================================
   DELETE EXAM
========================================================= */

app.delete(
  "/api/admin/exams/:examId",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const examIndex =
      database.exams.findIndex(
        (exam) =>
          exam.id ===
          req.params.examId
      )

    if (examIndex === -1) {
      return res.status(404).json({
        message:
          "Exam not found."
      })
    }

    const examId =
      req.params.examId

    database.exams.splice(
      examIndex,
      1
    )

    database.questions =
      database.questions.filter(
        (question) =>
          question.examId !==
          examId
      )

    writeDatabase(database)

    res.json({
      message:
        "Exam deleted successfully."
    })
  }
)

/* =========================================================
   ADMIN RESULTS
========================================================= */

app.get(
  "/api/admin/results",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const results =
      database.submissions
        .map(
          (submission) => {
            const student =
              database.students.find(
                (item) =>
                  item.id ===
                  submission.studentId
              )

            const exam =
              database.exams.find(
                (item) =>
                  item.id ===
                  submission.examId
              )

            return {
              ...submission,
              studentName:
                student?.name ||
                submission.studentId,
              examTitle:
                exam?.title ||
                submission.examId
            }
          }
        )
        .sort(
          (a, b) =>
            new Date(
              b.submittedAt
            ) -
            new Date(
              a.submittedAt
            )
        )

    res.json(results)
  }
)

/* =========================================================
   ADMIN DETAILED RESULT
========================================================= */

app.get(
  "/api/admin/results/:submissionId",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const submission =
      database.submissions.find(
        (item) =>
          item.id ===
          req.params.submissionId
      )

    if (!submission) {
      return res.status(404).json({
        message:
          "Result not found."
      })
    }

    const student =
      database.students.find(
        (item) =>
          item.id ===
          submission.studentId
      )

    const exam =
      database.exams.find(
        (item) =>
          item.id ===
          submission.examId
      )

    res.json({
      ...submission,
      student: student
        ? {
            id: student.id,
            name: student.name,
            email: student.email
          }
        : null,
      exam: exam
        ? {
            id: exam.id,
            title: exam.title,
            durationMinutes:
              exam.durationMinutes
          }
        : null
    })
  }
)

/* =========================================================
   ADMIN STUDENTS
========================================================= */

app.get(
  "/api/admin/students",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const students =
      database.students
        .filter(
          (student) =>
            student.role ===
            "student"
        )
        .map(
          (student) => ({
            id: student.id,
            name: student.name,
            email: student.email,
            role: student.role,
            status:
              student.status ||
              "active",
            createdAt:
              student.createdAt,
            resultCount:
              database.submissions.filter(
                (submission) =>
                  submission.studentId ===
                  student.id
              ).length
          })
        )

    res.json(students)
  }
)

/* =========================================================
   CREATE STUDENT
========================================================= */

app.post(
  "/api/admin/students",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        id,
        name,
        email = "",
        password
      } = req.body

      if (
        !id ||
        !name ||
        !password
      ) {
        return res.status(400).json({
          message:
            "Student ID, name and password are required."
        })
      }

      const database =
        readDatabase()

      const studentId =
        String(id)
          .trim()
          .toUpperCase()

      const existing =
        database.students.find(
          (student) =>
            String(
              student.id
            ).toUpperCase() ===
            studentId
        )

      if (existing) {
        return res.status(409).json({
          message:
            "A student with this ID already exists."
        })
      }

      const passwordHash =
        await bcrypt.hash(
          String(password),
          10
        )

      const student = {
        id: studentId,
        name:
          String(name).trim(),
        email:
          String(email).trim(),
        passwordHash,
        role: "student",
        status: "active",
        createdAt:
          new Date().toISOString()
      }

      database.students.push(
        student
      )

      writeDatabase(database)

      res.status(201).json({
        id: student.id,
        name: student.name,
        email: student.email,
        role: student.role,
        status: student.status
      })
    } catch (error) {
      console.error(
        "Create student error:",
        error
      )

      res.status(500).json({
        message:
          "Failed to create student."
      })
    }
  }
)

/* =========================================================
   ENABLE / DISABLE STUDENT
========================================================= */

app.patch(
  "/api/admin/students/:studentId/status",
  authenticateToken,
  requireAdmin,
  (req, res) => {
    const database =
      readDatabase()

    const student =
      database.students.find(
        (item) =>
          item.id ===
          req.params.studentId
      )

    if (!student) {
      return res.status(404).json({
        message:
          "Student not found."
      })
    }

    if (
      student.role ===
      "admin"
    ) {
      return res.status(400).json({
        message:
          "Administrator accounts cannot be disabled here."
      })
    }

    const {
      disabled
    } = req.body

    student.status =
      disabled
        ? "disabled"
        : "active"

    writeDatabase(database)

    res.json({
      message:
        disabled
          ? "Student account disabled."
          : "Student account enabled.",
      student: {
        id: student.id,
        name: student.name,
        email: student.email,
        status:
          student.status
      }
    })
  }
)

/* =========================================================
   RESET STUDENT PASSWORD
========================================================= */

app.patch(
  "/api/admin/students/:studentId/password",
  authenticateToken,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        password
      } = req.body

      if (!password) {
        return res.status(400).json({
          message:
            "New password is required."
        })
      }

      const database =
        readDatabase()

      const student =
        database.students.find(
          (item) =>
            item.id ===
            req.params.studentId
        )

      if (!student) {
        return res.status(404).json({
          message:
            "Student not found."
        })
      }

      if (
        student.role ===
        "admin"
      ) {
        return res.status(400).json({
          message:
            "Administrator password cannot be reset here."
        })
      }

      student.passwordHash =
        await bcrypt.hash(
          String(password),
          10
        )

      writeDatabase(database)

      res.json({
        message:
          "Student password updated successfully."
      })
    } catch (error) {
      console.error(
        "Reset password error:",
        error
      )

      res.status(500).json({
        message:
          "Failed to update student password."
      })
    }
  }
)

/* =========================================================
   GLOBAL ERROR HANDLER
========================================================= */

app.use(
  (error, req, res, next) => {
    console.error(
      "Unhandled backend error:",
      error
    )

    if (res.headersSent) {
      return next(error)
    }

    res.status(500).json({
      message:
        "Internal server error.",
      error:
        process.env.NODE_ENV ===
        "development"
          ? error.message
          : undefined
    })
  }
)

/* =========================================================
   START SERVER
========================================================= */

async function startServer() {
  try {
    await seedDatabase()

    app.listen(
      PORT,
      () => {
        console.log("")
        console.log(
          "======================================"
        )
        console.log(
          "REMOTE EXAM BACKEND RUNNING"
        )
        console.log(
          "======================================"
        )
        console.log(
          `Server: http://localhost:${PORT}`
        )
        console.log("")
        console.log(
          "Student: STUDENT001 / 123456"
        )
        console.log(
          "Admin:   ADMIN001 / Admin@123"
        )
        console.log(
          "======================================"
        )
        console.log("")
      }
    )
  } catch (error) {
    console.error(
      "Failed to start backend:",
      error
    )
  }
}

startServer()