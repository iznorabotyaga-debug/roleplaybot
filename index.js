const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField, REST, Routes, SlashCommandBuilder } = require('discord.js');

// Данные авторизации
const token = 'MTUwODA4ODc0OTA4MTM2MjQ0Mw.GcKtEj.qSWc7PT37vbQ5etDCtH1UX3u2eDa1tiXvE-Low';
const clientId = '1508088749081362443'; 

const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds, 
        GatewayIntentBits.GuildMembers 
    ] 
});

const rpSessions = new Map();

// --- 1. Определение Слеш-команд (с подсказками и аргументами) ---
const commands = [
    new SlashCommandBuilder()
        .setName('help')
        .setDescription('📚 Показать доступные команды'),
        
    new SlashCommandBuilder()
        .setName('ka')
        .setDescription('📋 Кадровый аудит (только для руководства)')
        .addStringOption(option => 
            option.setName('действие')
                .setDescription('Что нужно сделать с игроком?')
                .setRequired(true)
                .addChoices(
                    { name: 'Повысить', value: 'повысить' },
                    { name: 'Понизить', value: 'понизить' },
                    { name: 'Уволить', value: 'уволить' },
                    { name: 'Принять', value: 'принять' }
                ))
        .addUserOption(option => 
            option.setName('пользователь')
                .setDescription('Выберите игрока')
                .setRequired(true))
        .addStringOption(option => 
            option.setName('ранг')
                .setDescription('Название нового ранга/должности')
                .setRequired(true))
        .addStringOption(option => 
            option.setName('причина')
                .setDescription('Укажите причину')
                .setRequired(true)),
                
    new SlashCommandBuilder()
        .setName('взять')
        .setDescription('📦 Взятие предмета со склада (только для Гос.Фракций)')
        .addStringOption(option => 
            option.setName('предмет')
                .setDescription('Какой предмет вы берёте? (например: бронежилет 100%)')
                .setRequired(true)),
                
    new SlashCommandBuilder()
        .setName('статик')
        .setDescription('🆔 Узнать свой или чужой порядковый номер на сервере')
        .addUserOption(option => 
            option.setName('пользователь')
                .setDescription('Выберите пользователя (оставьте пустым, чтобы узнать свой)')
                .setRequired(false)),
                
    new SlashCommandBuilder()
        .setName('rp')
        .setDescription('🎭 Создать событие RP (Только для Администраторов)')
        .addStringOption(option => 
            option.setName('дата')
                .setDescription('Дата в формате xx.xx.xxxx')
                .setRequired(true))
        .addStringOption(option => 
            option.setName('время')
                .setDescription('Время в формате xx:xx')
                .setRequired(true))
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator) 
].map(command => command.toJSON());

// Регистрация команд при запуске бота
const rest = new REST({ version: '10' }).setToken(token);

client.once('ready', async () => {
    console.log(`✅ Бот ${client.user.tag} успешно запущен!`);
    
    try {
        console.log('Начало регистрации слеш-команд (/) ...');
        await rest.put(
            Routes.applicationCommands(clientId),
            { body: commands }
        );
        console.log('✅ Слеш-команды успешно зарегистрированы!');
    } catch (error) {
        console.error('Ошибка при регистрации команд:', error);
    }
});

// --- 2. Обработка Слеш-команд и Кнопок ---
client.on('interactionCreate', async interaction => {
    // 2.1 Обработка Слеш-команд
    if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;

        // --- /help ---
        if (commandName === 'help') {
            const helpEmbed = new EmbedBuilder()
                .setColor('#3498DB')
                .setTitle('📚 Доступные слеш-команды')
                .addFields(
                    { name: '`/ka`', value: 'Кадровый аудит (повысить, понизить, уволить, принять)' },
                    { name: '`/взять`', value: 'Взятие предмета со склада' },
                    { name: '`/статик`', value: 'Узнать свой или чужой порядковый номер на сервере' },
                    { name: '`/rp`', value: 'Создать событие RP (Только для Администраторов)' }
                )
                .setTimestamp()
                .setFooter({ text: 'Discord Bot', iconURL: client.user.displayAvatarURL() });

            return interaction.reply({ embeds: [helpEmbed] });
        }

        // --- /rp ---
        if (commandName === 'rp') {
            if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
                return interaction.reply({ content: '⚠️ У вас нет прав администратора для использования этой команды.', ephemeral: true });
            }

            const date = interaction.options.getString('дата');
            const time = interaction.options.getString('время');

            const row = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('rp_join').setLabel('Присоединиться').setStyle(ButtonStyle.Success),
                new ButtonBuilder().setCustomId('rp_leave').setLabel('Покинуть').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId('rp_checkin').setLabel('Отметиться').setStyle(ButtonStyle.Primary)
            );

            const rpEmbed = new EmbedBuilder()
                .setColor('#E67E22')
                .setTitle('🎭 Запланирована RP Ситуация')
                .setDescription(`**Организатор:** <@${interaction.user.id}>\n**Дата:** ${date}\n**Время:** ${time}\n\n**Участники (0):**\n*Пусто*`)
                .setTimestamp()
                .setFooter({ text: 'Нажмите кнопки ниже, чтобы взаимодействовать с событием' });

            const sentMessage = await interaction.reply({ 
                content: '<@&1476594433733431379>', 
                embeds: [rpEmbed], 
                components: [row],
                fetchReply: true 
            });

            rpSessions.set(sentMessage.id, {
                organizer: interaction.user.id,
                date: date,
                time: time,
                participants: new Set(),
                checkedIn: new Set()
            });
        }

        // --- /ka ---
        if (commandName === 'ka') {
            // Список ролей, которым доступен кадровый аудит
            const kaRoles = [
                '1476593127421644831', // Старая роль 1
                '1478351142596513802', // Старая роль 2
                '1509246257313480775', // Новая роль 1
                '1476593859122434160'  // Новая роль 2
            ];

            // Проверяем, есть ли у пользователя хотя бы одна роль из списка
            const hasKaRole = interaction.member.roles.cache.some(role => kaRoles.includes(role.id));

            if (!hasKaRole) {
                return interaction.reply({ content: '⚠️ У вас нет прав для использования этой команды. Необходима роль руководства.', ephemeral: true });
            }

            const actionKey = interaction.options.getString('действие');
            const targetUser = interaction.options.getUser('пользователь');
            const rank = interaction.options.getString('ранг');
            const reason = interaction.options.getString('причина');

            let actionDescription = '';
            switch(actionKey) {
                case 'повысить': actionDescription = `повысил игрока <@${targetUser.id}> до ранга`; break;
                case 'понизить': actionDescription = `понизил игрока <@${targetUser.id}> до ранга`; break;
                case 'принять': actionDescription = `принял игрока <@${targetUser.id}> на должность`; break;
                case 'уволить': actionDescription = `уволил игрока <@${targetUser.id}> с должности`; break;
            }

            const embedColor = (actionKey === 'уволить' || actionKey === 'понизить') ? '#E74C3C' : '#5865F2';

            const auditEmbed = new EmbedBuilder()
                .setColor(embedColor)
                .setTitle('📋 Кадровый аудит')
                .setDescription(`Игрок <@${interaction.user.id}> ${actionDescription} **${rank}**\n\n**Причина:** ${reason}`)
                .setTimestamp()
                .setFooter({ text: `Аудит от: ${interaction.user.username}`, iconURL: interaction.user.displayAvatarURL() });

            await interaction.reply({ embeds: [auditEmbed] });
        }

        // --- /взять ---
        if (commandName === 'взять') {
            const hasTakeRole = interaction.member.roles.cache.has('1478351021292916736') || 
                                interaction.member.roles.cache.some(role => role.name === 'Гос.Фракции');

            if (!hasTakeRole) {
                return interaction.reply({ content: '⚠️ У вас нет прав для использования этой команды. Необходима роль <@&1478351021292916736> или **Гос.Фракции**.', ephemeral: true });
            }

            const item = interaction.options.getString('предмет');

            const takeEmbed = new EmbedBuilder()
                .setColor('#2ECC71')
                .setTitle('📦 Взятие со склада')
                .setDescription(`Игрок <@${interaction.user.id}> взял **${item}**`)
                .setTimestamp()
                .setFooter({ text: `Склад: ${interaction.user.username}`, iconURL: interaction.user.displayAvatarURL() });

            await interaction.reply({ embeds: [takeEmbed] });
        }

        // --- /статик ---
        if (commandName === 'статик') {
            const targetUser = interaction.options.getUser('пользователь') || interaction.user;
            await interaction.deferReply();

            try {
                const members = await interaction.guild.members.fetch();
                const sortedMembers = Array.from(members.values()).sort((a, b) => a.joinedTimestamp - b.joinedTimestamp);
                const index = sortedMembers.findIndex(m => m.id === targetUser.id);
                
                if (index === -1) {
                    return interaction.editReply({ content: '⚠️ Не удалось найти пользователя на сервере.' });
                }
                
                const staticId = index + 1; 

                const staticEmbed = new EmbedBuilder()
                    .setColor('#F1C40F')
                    .setTitle('🆔 Статический ID')
                    .setDescription(`Статик игрока <@${targetUser.id}>: **${staticId}**\n*(по времени входа на сервер)*`)
                    .setTimestamp()
                    .setFooter({ text: `Запросил: ${interaction.user.username}`, iconURL: interaction.user.displayAvatarURL() });

                await interaction.editReply({ embeds: [staticEmbed] });
            } catch (error) {
                console.error(error);
                await interaction.editReply({ content: '⚠️ Ошибка при получении статика. Убедитесь, что у бота включен **Server Members Intent**.' });
            }
        }
    }

    // 2.2 Обработка нажатий на Кнопки (RP Сессии)
    else if (interaction.isButton()) {
        const session = rpSessions.get(interaction.message.id);
        if (!session) {
            return interaction.reply({ content: '⚠️ Эта сессия RP устарела или бот был перезагружен.', ephemeral: true });
        }

        const userId = interaction.user.id;
        let updated = false;

        if (interaction.customId === 'rp_join') {
            if (!session.participants.has(userId)) {
                session.participants.add(userId);
                updated = true;
            } else {
                return interaction.reply({ content: 'Вы уже присоединились к этому RP!', ephemeral: true });
            }
        } else if (interaction.customId === 'rp_leave') {
            if (session.participants.has(userId)) {
                session.participants.delete(userId);
                session.checkedIn.delete(userId); 
                updated = true;
            } else {
                return interaction.reply({ content: 'Вас и так нет в списке участников.', ephemeral: true });
            }
        } else if (interaction.customId === 'rp_checkin') {
            if (!session.participants.has(userId)) {
                return interaction.reply({ content: 'Сначала нужно присоединиться к RP (кнопка "Присоединиться")!', ephemeral: true });
            }
            if (!session.checkedIn.has(userId)) {
                session.checkedIn.add(userId);
                updated = true;
            } else {
                return interaction.reply({ content: 'Вы уже отметились!', ephemeral: true });
            }
        }

        if (updated) {
            await interaction.deferUpdate();

            let participantsText = '';
            if (session.participants.size === 0) {
                participantsText = '*Пусто*';
            } else {
                try {
                    const members = await interaction.guild.members.fetch();
                    const sortedMembers = Array.from(members.values()).sort((a, b) => a.joinedTimestamp - b.joinedTimestamp);
                    
                    let count = 1;
                    for (const pid of session.participants) {
                        const index = sortedMembers.findIndex(m => m.id === pid);
                        const staticId = index !== -1 ? (index + 1) : '?';
                        const checkMark = session.checkedIn.has(pid) ? '✅ Отметился' : '⏳ Ожидается';
                        
                        participantsText += `**${count}.** <@${pid}> | Статик: **${staticId}** | ${checkMark}\n`;
                        count++;
                    }
                } catch (error) {
                    let count = 1;
                    for (const pid of session.participants) {
                        const checkMark = session.checkedIn.has(pid) ? '✅ Отметился' : '⏳ Ожидается';
                        participantsText += `**${count}.** <@${pid}> | ${checkMark}\n`;
                        count++;
                    }
                }
            }

            const rpEmbed = new EmbedBuilder()
                .setColor('#E67E22')
                .setTitle('🎭 Запланирована RP Ситуация')
                .setDescription(`**Организатор:** <@${session.organizer}>\n**Дата:** ${session.date}\n**Время:** ${session.time}\n\n**Участники (${session.participants.size}):**\n${participantsText}`)
                .setTimestamp()
                .setFooter({ text: 'Нажмите кнопки ниже, чтобы взаимодействовать с событием' });

            await interaction.message.edit({ embeds: [rpEmbed] });
        }
    }
});

client.login(token);