import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/legal/LegalPage';
import { legalInfo } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Política de Privacidade',
  description: 'Quais dados o Nodus guarda, por quê, por quanto tempo e como exercer seus direitos (LGPD).',
};

export default function PrivacidadePage() {
  const { ownerName, contactEmail, providers } = legalInfo();
  const mail = <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;

  return (
    <LegalPage title="Política de Privacidade">
      <p>
        Esta política explica, em linguagem direta, quais dados o Nodus guarda, para quê, com quem eles são compartilhados e
        como você exerce os direitos previstos na Lei Geral de Proteção de Dados (Lei nº 13.709/2018, “LGPD”).
      </p>

      <h2>1. Quem é o responsável</h2>
      <p>
        O Nodus é um projeto pessoal, gratuito e sem fins lucrativos, mantido por <strong>{ownerName}</strong>, que é o
        controlador dos dados tratados aqui (LGPD, art. 5º, VI). Contato para qualquer assunto sobre privacidade: {mail}.
      </p>
      <p>
        Por ser um agente de tratamento de pequeno porte, não há encarregado (DPO) formalmente nomeado (Resolução CD/ANPD nº
        2/2022, art. 11); o canal acima cumpre essa função.
      </p>

      <h2>2. Quais dados guardamos</h2>
      <ul>
        <li>
          <strong>Conta:</strong> nome, e-mail e senha. A senha nunca é guardada: guardamos só um resumo criptográfico
          irreversível (bcrypt).
        </li>
        <li>
          <strong>Dados que você digita:</strong> lançamentos (valor, descrição, data, categoria, forma de pagamento e
          observação, quando você preenche), categorias e orçamentos, cartões (apelido, cor, dias de fechamento e
          vencimento, limite), pagamentos de fatura e empréstimos a receber (o nome ou apelido que você der a quem recebeu,
          valor, datas, devoluções e observação). O nome de quem recebeu um empréstimo é dado de outra pessoa: anote só o
          que você precisa para lembrar quem deve.
        </li>
        <li>
          <strong>Registro do aceite:</strong> data e versão dos Termos e desta Política que você aceitou.
        </li>
        <li>
          <strong>Dados técnicos de segurança:</strong> endereço IP, data e hora, rota acessada e código de resposta nos
          registros (logs) do servidor; contadores de tentativas de login, ligados a um resumo criptográfico do e-mail
          digitado, e de requisições por IP.
        </li>
      </ul>
      <p>
        <strong>Não</strong> pedimos nem guardamos número de cartão, CVV, CPF, senha de banco ou qualquer dado pessoal
        sensível (LGPD, art. 5º, II). O Nodus não se conecta ao seu banco: só existe o que você mesmo digita. Evite escrever
        dados de outras pessoas ou dados sensíveis (como informações de saúde) nas descrições e observações.
      </p>

      <h2>3. Para que usamos e com qual base legal</h2>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Finalidades e bases legais">
        <table>
          <thead>
            <tr>
              <th scope="col">Finalidade</th>
              <th scope="col">Dados</th>
              <th scope="col">Base legal (LGPD, art. 7º)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Criar sua conta, autenticar e mostrar suas finanças</td>
              <td>Conta e dados que você digita</td>
              <td>Execução dos Termos de Uso que você aceitou (inciso V)</td>
            </tr>
            <tr>
              <td>Proteger contas contra invasão, abuso e spam</td>
              <td>Dados técnicos de segurança</td>
              <td>Legítimo interesse (inciso IX e art. 10), limitado ao estritamente necessário</td>
            </tr>
            <tr>
              <td>Provar que você aceitou os Termos e esta Política</td>
              <td>Registro do aceite</td>
              <td>Exercício regular de direitos (inciso VI)</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>
        Não usamos seus dados para publicidade, perfilamento, venda, treinamento de inteligência artificial ou qualquer
        finalidade além das listadas acima.
      </p>

      <h2>4. Com quem compartilhamos</h2>
      <p>Ninguém compra ou recebe seus dados. Eles ficam armazenados em provedores de infraestrutura (operadores), que os processam apenas para manter o serviço no ar:</p>
      <ul>
        {providers.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      <p>
        <strong>Transferência internacional:</strong> alguns desses provedores mantêm servidores fora do Brasil. Nesses
        casos a transferência ocorre para executar o serviço que você contratou (LGPD, art. 33, IX), com provedores que
        adotam garantias contratuais de proteção de dados. Sempre que disponível, escolhemos a região de São Paulo.
      </p>
      <p>Os dados só seriam entregues a autoridades mediante ordem judicial ou obrigação legal.</p>

      <h2 id="cookies">5. Cookies e armazenamento no navegador</h2>
      <p>
        O Nodus <strong>não usa</strong> cookies de publicidade, de análise (analytics) ou de terceiros, nem scripts de
        rastreamento. Usamos apenas o estritamente necessário para o site funcionar e para guardar escolhas que você mesmo
        faz (como o tema) — por isso não pedimos consentimento para eles (são indispensáveis ao serviço que você
        solicitou):
      </p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Cookies e armazenamento no navegador">
        <table>
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Tipo</th>
              <th scope="col">Para quê</th>
              <th scope="col">Duração</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>__Host-nodus_session</code>
              </td>
              <td>Cookie essencial, HttpOnly, Secure</td>
              <td>Mantém você conectado. Inacessível a scripts da página.</td>
              <td>7 dias, ou até você sair</td>
            </tr>
            <tr>
              <td>
                <code>nodus_tema</code>
              </td>
              <td>Cookie de preferência, só existe se você escolher um tema</td>
              <td>Lembra o tema que você escolheu (claro ou escuro), para a página já abrir nele. Não identifica você.</td>
              <td>1 ano, ou até você voltar para &quot;Sistema&quot;</td>
            </tr>
            <tr>
              <td>
                <code>nodus:month</code>
              </td>
              <td>sessionStorage</td>
              <td>Lembra o mês aberto enquanto a aba estiver aberta</td>
              <td>Até fechar a aba</td>
            </tr>
            <tr>
              <td>
                <code>nodus:filtro</code>
              </td>
              <td>sessionStorage</td>
              <td>Lembra o filtro de despesas (categorias e meio de pagamento) enquanto a aba estiver aberta</td>
              <td>Até fechar a aba ou limpar o filtro</td>
            </tr>
            <tr>
              <td>
                <code>nodus:cookie-notice</code>
              </td>
              <td>localStorage</td>
              <td>Lembra que você já viu o aviso de cookies</td>
              <td>Até você limpar os dados do navegador</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>Bloquear o cookie de sessão nas configurações do navegador impede o login.</p>

      <h2>6. Por quanto tempo guardamos</h2>
      <ul>
        <li>Conta e dados financeiros: enquanto a conta existir. Ao excluir a conta, tudo é apagado do banco na hora.</li>
        <li>
          Histórico de restauração do provedor de banco de dados: até 7 dias (no plano gratuito atual, 6 horas), depois é
          descartado automaticamente.
        </li>
        <li>Cópias de segurança feitas pelo responsável, guardadas de forma protegida: até 30 dias.</li>
        <li>Logs do servidor: até 30 dias.</li>
        <li>Contadores de tentativas de login: até 24 horas após a última tentativa ou bloqueio.</li>
        <li>Registro do aceite: enquanto a conta existir.</li>
      </ul>

      <h2>7. Seus direitos (LGPD, art. 18)</h2>
      <p>A maior parte você exerce sozinho, na hora, em <Link href="/conta">Minha conta</Link>:</p>
      <ul>
        <li>
          <strong>Confirmação e acesso</strong> aos dados e <strong>portabilidade</strong>: botão “Baixar meus dados” (arquivo
          JSON com tudo o que guardamos sobre você).
        </li>
        <li>
          <strong>Correção:</strong> edite seu nome em Minha conta e qualquer lançamento, categoria ou cartão nas telas do app.
        </li>
        <li>
          <strong>Eliminação:</strong> botão “Excluir minha conta”, que apaga a conta e todos os dados ligados a ela.
        </li>
      </ul>
      <p>
        Para os demais direitos (informação sobre compartilhamento, revisão, oposição ao tratamento por legítimo interesse
        ou qualquer dúvida), escreva para {mail}. Respondemos em até 15 dias (art. 19, II). Você também pode peticionar à
        Autoridade Nacional de Proteção de Dados (ANPD) em{' '}
        <a href="https://www.gov.br/anpd" rel="noopener noreferrer" target="_blank">
          gov.br/anpd
        </a>
        .
      </p>

      <h2>8. Segurança</h2>
      <p>
        Todo o tráfego é criptografado (HTTPS com HSTS). As senhas são guardadas com bcrypt. A sessão fica num cookie
        inacessível a scripts, e o login é bloqueado temporariamente após 3 senhas erradas seguidas. A página roda com
        política de segurança de conteúdo (CSP) restritiva, e cada conta só enxerga os próprios dados.
      </p>
      <p>
        Nenhum sistema é invulnerável. Se ocorrer um incidente de segurança que possa trazer risco ou dano relevante a você,
        comunicaremos os titulares afetados e a ANPD (LGPD, art. 48), dizendo o que aconteceu e o que fazer.
      </p>

      <h2>9. Idade mínima</h2>
      <p>O Nodus é destinado a maiores de 18 anos. Não coletamos intencionalmente dados de crianças ou adolescentes.</p>

      <h2>10. Mudanças nesta política</h2>
      <p>
        A versão e a data no topo da página mudam a cada alteração. Mudanças relevantes (novos dados, novas finalidades ou
        novos compartilhamentos) serão avisadas no app e pedirão um novo aceite antes de valer para você.
      </p>
    </LegalPage>
  );
}
