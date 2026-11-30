package com.portfolio.Pet.Clinic.API.security;

import com.portfolio.Pet.Clinic.API.Entities.User;
import com.portfolio.Pet.Clinic.API.Repositories.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

@Component
public class AdminSeedConfig implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeedConfig.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${ADMIN_EMAIL:admin@sistema.com}")
    private String adminEmail;

    @Value("${ADMIN_PASSWORD:}")
    private String adminPassword;

    public AdminSeedConfig(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        if (!StringUtils.hasText(adminPassword)) {
            log.info("ADMIN_PASSWORD nao definida; seed de administrador ignorado.");
            return;
        }
        if (userRepository.findByEmail(adminEmail).isPresent()) {
            return;
        }
        User admin = new User(adminEmail, passwordEncoder.encode(adminPassword), Role.ADMIN);
        admin.setEmail(adminEmail);
        userRepository.save(admin);
        log.info("Administrador '{}' criado com sucesso.", adminEmail);
    }
}
