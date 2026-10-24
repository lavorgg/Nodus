import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/legal/LegalPage';
import { legalInfo } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Termos de Uso',
  description: 'Regras de uso do Nodus: o que o serviço é, o que não é, responsabilidades e limitações.',
};

export default function TermosPage() {
  const { ownerName, contactEmail } = legalInfo();
  const mail = <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;

  return (
    <LegalPage title="Termos de Uso">
      <p>
        Estes Termos regem o uso do Nodus, mantido por <strong>{ownerName}</strong>. Ao criar uma conta você declara que leu e
        concorda com eles e com a <Link href="/privacidade">Política de Privacidade</Link>. Se não concordar, não crie a conta.
      </p>

      <h2>1. O que o Nodus é — e o que não é</h2>
      <p>
        O Nodus é uma ferramenta pessoal e gratuita para <strong>anotar e visualizar</strong> receitas, despesas e faturas de
        cartão que você mesmo digita. Ele:
      </p>
      <ul>
        <li>não é banco, instituição de pagamento nem corretora, e não movimenta dinheiro;</li>
        <li>não se conecta à sua conta bancária nem ao seu cartão;</li>
        <li>
          não oferece consultoria financeira, contábil ou tributária. Projeções, “leituras do mês” e faturas calculadas são
          estimativas automáticas feitas com os dados que você digitou e podem divergir dos valores do seu banco. Para
          decisões financeiras, use sempre os extratos oficiais.
        </li>
      </ul>

      <h2>2. Quem pode usar</h2>
      <ul>
        <li>Maiores de 18 anos, com acesso por convite do responsável.</li>
        <li>Uma conta por pessoa, com nome e e-mail verdadeiros.</li>
        <li>
          Você é responsável por manter sua senha em sigilo e por tudo o que for feito com ela. Suspeita de acesso indevido?
          Troque a senha em <Link href="/conta">Minha conta</Link> (isso desconecta todos os outros aparelhos) e avise {mail}.
        </li>
      </ul>

      <h2>3. Uso aceitável</h2>
      <p>É proibido:</p>
      <ul>
        <li>tentar acessar contas ou dados de outras pessoas, ou burlar autenticação, limites e bloqueios;</li>
        <li>fazer testes de invasão ou varredura de vulnerabilidades sem autorização por escrito;</li>
        <li>usar robôs, scripts ou automações que sobrecarreguem o serviço;</li>
        <li>inserir conteúdo ilícito, ou dados pessoais de terceiros sem autorização deles;</li>
        <li>revender, sublicenciar ou oferecer o serviço a terceiros.</li>
      </ul>
      <p>
        Encontrou uma falha de segurança? Conte para {mail} antes de divulgar. Agradecemos e corrigimos o quanto antes.
      </p>

      <h2>4. Seus dados</h2>
      <p>
        Os dados que você digita são seus. Você nos autoriza a armazená-los e processá-los apenas para prestar o serviço,
        conforme a <Link href="/privacidade">Política de Privacidade</Link>. Você pode baixá-los ou excluí-los a qualquer
        momento em <Link href="/conta">Minha conta</Link>.
      </p>

      <h2>5. Disponibilidade</h2>
      <p>
        O Nodus é um projeto pessoal, oferecido gratuitamente e “no estado em que se encontra”. Ele pode ficar fora do ar,
        mudar ou ser descontinuado. Se for descontinuado, avisaremos com pelo menos 30 dias de antecedência sempre que
        possível, para você exportar seus dados. Faça cópias periódicas pelo botão “Baixar meus dados”.
      </p>

      <h2>6. Responsabilidade</h2>
      <p>
        Na máxima extensão permitida pela lei, o responsável pelo Nodus não responde por decisões financeiras tomadas com base
        nas informações do app, por diferenças entre os cálculos do app e os do seu banco, nem por perdas decorrentes de
        indisponibilidade ou do uso indevido da sua senha por terceiros a quem você a tenha fornecido. Nada nestes Termos
        exclui responsabilidade por dolo ou culpa grave, nem afasta direitos que a lei garante a você e que não possam ser
        afastados por contrato.
      </p>

      <h2>7. Suspensão e encerramento</h2>
      <p>
        Você pode encerrar sua conta a qualquer momento em <Link href="/conta">Minha conta</Link>. Contas que violem estes
        Termos podem ser suspensas ou encerradas; quando possível, avisaremos antes e daremos prazo para exportar os dados.
      </p>

      <h2>8. Mudanças nestes Termos</h2>
      <p>
        Alterações relevantes serão avisadas no app e exigirão novo aceite antes de valer para você. Se não concordar com a
        nova versão, você pode exportar seus dados e excluir a conta.
      </p>

      <h2>9. Lei aplicável e foro</h2>
      <p>
        Estes Termos seguem a lei brasileira. Fica eleito o foro do seu domicílio para resolver qualquer questão
        relacionada a eles.
      </p>

      <h2>10. Contato</h2>
      <p>{mail}</p>
    </LegalPage>
  );
}
