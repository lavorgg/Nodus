import { z } from 'zod';
import { passwordProblem } from '../../lib/password';

const email = z.string().trim().toLowerCase().max(254, 'E-mail longo demais.').pipe(z.email('E-mail inválido.'));
const name = z.string().trim().min(2, 'Nome precisa ter ao menos 2 letras.').max(80, 'Nome longo demais (máx. 80).');

export const registerSchema = z
  .object({
    name,
    email,
    password: z.string().max(200, 'Senha longa demais.'),
    inviteCode: z.string().max(200).optional(),
    // Aceite explícito (caixa desmarcada por padrão na tela): a LGPD exige que
    // o controlador consiga provar o aceite — por isso a versão também é gravada.
    acceptTerms: z.literal(true, { error: 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.' }),
    termsVersion: z.string().min(1).max(40),
    // Campo-isca invisível para pessoas; robôs que preenchem tudo caem aqui.
    website: z.string().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    const problem = passwordProblem(v.password, v.email);
    if (problem) ctx.addIssue({ code: 'custom', path: ['password'], message: problem });
  });

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Informe a senha.').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.').max(200),
  newPassword: z.string().max(200, 'Senha longa demais.'),
});

export const updateAccountSchema = z.object({ name });

export const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Confirme com a sua senha.').max(200),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
