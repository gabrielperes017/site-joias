// server.js
import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import cors from "cors";
import path from "path";
import fs from "fs";
import multer from "multer";
import { fileURLToPath } from "url";
import db from "./src/config/db.js";

dotenv.config();

const app = express();

// ======= MIDDLEWARES =======
app.use(express.json());
app.use(cookieParser());

app.use(
  cors({
    origin: "http://localhost:3000",
    credentials: true,
  })
);

// ======= CAMINHOS =======
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ======= ARQUIVOS ESTÁTICOS =======
app.use("/css", express.static(path.join(__dirname, "style")));
app.use("/html", express.static(path.join(__dirname, "html")));
app.use("/js", express.static(path.join(__dirname, "js")));
app.use("/img", express.static(path.join(__dirname, "img")));
app.use("/aneis", express.static(path.join(__dirname, "aneis")));

// ======= PASTA DE UPLOADS =======
const uploadsDir = path.join(__dirname, "img", "produtos");

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Servir imagens dos produtos
app.use("/img/produtos", express.static(uploadsDir));

// ======= CONFIG MULTER =======
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },

  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();

    const fileName = `${Date.now()}-${Math.round(
      Math.random() * 1e9
    )}${ext}`;

    cb(null, fileName);
  },
});

const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
  },

  fileFilter: (req, file, cb) => {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype)) {
      return cb(new Error("Formato de imagem inválido."));
    }

    cb(null, true);
  },
});

// ======= TESTE BANCO =======
(async () => {
  try {
    await db.query("SELECT 1");
    console.log("✅ Banco de dados 'belle' conectado com sucesso!");
  } catch (err) {
    console.error("❌ Erro ao conectar no banco:", err.message);
  }
})();

// ======= AUTENTICAÇÃO =======
function autenticar(req, res, next) {
  const token = req.cookies.token;

  if (!token) {
    return res
      .status(401)
      .json({ message: "Usuário não autenticado." });
  }

  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res
      .status(401)
      .json({ message: "Token inválido ou expirado." });
  }
}

// ======= CADASTRO =======
app.post("/api/cadastro", async (req, res) => {
  const { nome, email, senha, telefone, genero } = req.body;

  if (!nome || !email || !senha || !telefone || !genero) {
    return res
      .status(400)
      .json({ message: "Preencha todos os campos." });
  }

  try {
    const [existe] = await db.query(
      "SELECT id FROM usuarios WHERE email = ?",
      [email]
    );

    if (existe.length > 0) {
      return res
        .status(400)
        .json({ message: "E-mail já cadastrado." });
    }

    const hash = await bcrypt.hash(senha, 10);

    await db.query(
      `
      INSERT INTO usuarios
      (nome, email, senha, telefone, genero, tipo, criado_em)
      VALUES (?, ?, ?, ?, ?, 'cliente', NOW())
      `,
      [nome, email, hash, telefone, genero]
    );

    res.status(201).json({
      message: "Usuário cadastrado com sucesso!",
    });
  } catch (error) {
    console.error("❌ Erro no cadastro:", error);

    res.status(500).json({
      message: "Erro interno no servidor.",
    });
  }
});

// ======= LOGIN =======
app.post("/api/login", async (req, res) => {
  const { email, senha } = req.body;

  if (!email || !senha) {
    return res
      .status(400)
      .json({ message: "Preencha todos os campos." });
  }

  try {
    const [rows] = await db.query(
      "SELECT * FROM usuarios WHERE email = ?",
      [email]
    );

    if (rows.length === 0) {
      return res
        .status(401)
        .json({ message: "Usuário não encontrado." });
    }

    const usuario = rows[0];

    const senhaCorreta = await bcrypt.compare(
      senha,
      usuario.senha
    );

    if (!senhaCorreta) {
      return res
        .status(401)
        .json({ message: "Senha incorreta." });
    }

    const token = jwt.sign(
      {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "2h",
      }
    );

    res.cookie("token", token, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      maxAge: 2 * 60 * 60 * 1000,
    });

    res.json({
      message: "Login realizado com sucesso!",

      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
      },
    });
  } catch (error) {
    console.error("❌ Erro no login:", error);

    res.status(500).json({
      message: "Erro interno no servidor.",
    });
  }
});

// ======= PERFIL =======
app.get("/api/perfil", autenticar, (req, res) => {
  res.json({
    usuario: req.usuario,
  });
});

// ======= LOGOUT =======
app.post("/api/logout", (req, res) => {
  res.clearCookie("token");

  res.json({
    message: "Logout realizado com sucesso.",
  });
});

// ======= CADASTRAR PRODUTO =======
app.post(
  "/api/produtos",
  autenticar,
  upload.single("produto_img"),
  async (req, res) => {
    try {
      const {
        produto_nome,
        produto_preco,
        quantidade,
      } = req.body;

      if (
        !produto_nome ||
        !produto_preco ||
        quantidade === undefined ||
        !req.file
      ) {
        return res.status(400).json({
          message:
            "Preencha todos os campos e envie uma imagem.",
        });
      }

      const preco = parseFloat(
        String(produto_preco).replace(",", ".")
      );

      const qtd = parseInt(quantidade, 10);

      if (isNaN(preco) || preco < 0) {
        return res
          .status(400)
          .json({ message: "Preço inválido." });
      }

      if (isNaN(qtd) || qtd < 0) {
        return res
          .status(400)
          .json({ message: "Quantidade inválida." });
      }

      const imgPath = `/img/produtos/${req.file.filename}`;

      const [result] = await db.query(
        `
        INSERT INTO produtos
        (
          user_id,
          produto_nome,
          produto_preco,
          produto_img,
          quantidade,
          criado_em
        )
        VALUES (?, ?, ?, ?, ?, NOW())
        `,
        [
          req.usuario.id,
          produto_nome.trim(),
          preco,
          imgPath,
          qtd,
        ]
      );

      res.status(201).json({
        message: "Produto cadastrado com sucesso!",

        produto: {
          id: result.insertId,
          produto_nome,
          produto_preco: preco,
          produto_img: imgPath,
          quantidade: qtd,
        },
      });
    } catch (err) {
      console.error(
        "❌ Erro ao cadastrar produto:",
        err
      );

      res.status(500).json({
        message:
          err.message || "Erro interno no servidor.",
      });
    }
  }
);

// ======= LISTAR PRODUTOS =======
app.get("/api/produtos", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        id,
        user_id,
        produto_nome,
        produto_preco,
        produto_img,
        quantidade,
        criado_em
      FROM produtos
      ORDER BY criado_em DESC
    `);

    res.json(rows);
  } catch (err) {
    console.error(
      "❌ Erro ao listar produtos:",
      err
    );

    res.status(500).json({
      message: "Erro interno no servidor.",
    });
  }
});

// ======= EXCLUIR PRODUTO =======
app.delete(
  "/api/produtos/:id",
  autenticar,
  async (req, res) => {
    try {
      const [result] = await db.query(
        `
        DELETE FROM produtos
        WHERE id = ? AND user_id = ?
        `,
        [req.params.id, req.usuario.id]
      );

      if (result.affectedRows === 0) {
        return res.status(404).json({
          message: "Produto não encontrado.",
        });
      }

      res.json({
        message: "Produto excluído.",
      });
    } catch (err) {
      console.error(
        "❌ Erro ao excluir produto:",
        err
      );

      res.status(500).json({
        message: "Erro interno no servidor.",
      });
    }
  }
);

// ======= PÁGINAS HTML =======
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "html", "main.html"));
});

app.get("/login", (req, res) => {
  res.sendFile(path.join(__dirname, "html", "login.html"));
});

app.get("/cadastro", (req, res) => {
  res.sendFile(path.join(__dirname, "html", "cadastro.html"));
});

app.get("/perfil", (req, res) => {
  res.sendFile(path.join(__dirname, "html", "perfil.html"));
});

app.get("/carrinho", (req, res) => {
  res.sendFile(path.join(__dirname, "html", "carrinho.html"));
});

app.get("/cadastro-produto", (req, res) => {
  res.sendFile(
    path.join(__dirname, "html", "cadastroProduto.html")
  );
});

// ======= INICIAR SERVIDOR =======
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(
    ` Servidor rodando em http://localhost:${PORT}`
  );
});