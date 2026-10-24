import bcrypt from 'bcryptjs';

// bcryptjs (JS puro) em vez de bcrypt (nativo): zero compilação na instalação,
// funciona igual em Windows, macOS, Linux, Alpine e serverless. Custo: hashing
// ~30% mais lento — irrelevante para um login, decisivo para "npm install não falha".
const ROUNDS = 11;

export const hashPassword = (plain: string) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/**
 * Hash fixo usado quando o e-mail não existe: o login gasta o mesmo tempo nos
 * dois casos, então medir a latência não revela quais e-mails têm conta.
 */
export const DUMMY_HASH = bcrypt.hashSync('nodus-timing-equalizer', ROUNDS);

/**
 * O bcrypt só usa os primeiros 72 BYTES. "72 caracteres" não basta: com
 * acentos ou emoji, 72 caracteres passam de 72 bytes e o final da senha seria
 * ignorado sem aviso (duas senhas diferentes virariam a mesma).
 */
export const MAX_PASSWORD_BYTES = 72;
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Senhas que aparecem no topo de todo vazamento (inclusive as brasileiras).
 * Regras de composição ("1 maiúscula, 1 símbolo") não ajudam — a recomendação
 * atual (NIST SP 800-63B) é tamanho mínimo + recusar senhas conhecidas.
 */
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '12341234', '11223344',
  'password', 'password1', 'password123', 'senha123', 'senha1234', 'senhasenha', 'minhasenha',
  'qwerty123', 'qwertyuiop', 'abc12345', 'abcd1234', 'iloveyou', 'admin123', 'administrador',
  'brasil123', 'flamengo', 'corinthians', 'palmeiras', 'mudar123', 'trocar123', 'nodus1234', 'nodusnodus',
]);

/** Retorna a mensagem de erro, ou null se a senha é aceitável. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `A senha precisa ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) return 'Senha longa demais (máx. 72 bytes).';
  const lower = password.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(password)) return 'Essa senha é muito comum. Escolha outra.';
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return 'A senha não pode conter o seu e-mail.';
  return null;
}
